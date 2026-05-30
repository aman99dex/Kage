const router = require('express').Router()
const db     = require('../db')
const auth   = require('../middleware/auth')
const PLANS  = require('../plans')

const stripe = process.env.STRIPE_SECRET_KEY
  ? require('stripe')(process.env.STRIPE_SECRET_KEY)
  : null

const DASHBOARD = process.env.DASHBOARD_URL || 'http://localhost:3000'

/* GET /billing/status — current plan for the logged-in user */
router.get('/status', auth, (req, res) => {
  const user = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.id)
  const plan = PLANS[user.plan] || PLANS.free
  res.json({ plan: user.plan, ...plan })
})

/* POST /billing/checkout — create Stripe Checkout session */
router.post('/checkout', auth, async (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Stripe not configured' })

  const { plan } = req.body
  if (!PLANS[plan] || plan === 'free') return res.status(400).json({ error: 'Invalid plan' })
  if (!PLANS[plan].price_id) return res.status(503).json({ error: 'Price ID not configured' })

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)

  /* get or create Stripe customer so the portal works later */
  let customerId = user.stripe_customer_id
  if (!customerId) {
    const customer = await stripe.customers.create({ email: user.email })
    customerId = customer.id
    db.prepare('UPDATE users SET stripe_customer_id = ? WHERE id = ?').run(customerId, user.id)
  }

  const session = await stripe.checkout.sessions.create({
    customer:             customerId,
    mode:                 'subscription',
    payment_method_types: ['card'],
    line_items:           [{ price: PLANS[plan].price_id, quantity: 1 }],
    success_url:          `${DASHBOARD}/dashboard?upgraded=${plan}`,
    cancel_url:           `${DASHBOARD}/dashboard`,
  })

  res.json({ url: session.url })
})

/* POST /billing/portal — Stripe customer portal (manage/cancel) */
router.post('/portal', auth, async (req, res) => {
  if (!stripe) return res.status(503).json({ error: 'Stripe not configured' })

  const user = db.prepare('SELECT stripe_customer_id FROM users WHERE id = ?').get(req.user.id)
  if (!user.stripe_customer_id) return res.status(400).json({ error: 'No subscription found' })

  const session = await stripe.billingPortal.sessions.create({
    customer:   user.stripe_customer_id,
    return_url: `${DASHBOARD}/dashboard`,
  })

  res.json({ url: session.url })
})

/*
 * POST /billing/webhook — Stripe sends events here.
 *
 * Requires raw body (not parsed JSON) — handled in server.js.
 * Test locally with: stripe listen --forward-to localhost:3001/billing/webhook
 */
async function webhookHandler(req, res) {
  if (!stripe) return res.status(503).send('Stripe not configured')

  const sig = req.headers['stripe-signature']
  let event

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET)
  } catch {
    return res.status(400).send('Webhook signature invalid')
  }

  switch (event.type) {

    case 'checkout.session.completed': {
      /* subscription started — update plan */
      const session      = event.data.object
      const subscription = await stripe.subscriptions.retrieve(session.subscription)
      const priceId      = subscription.items.data[0].price.id
      const plan         = Object.keys(PLANS).find(p => PLANS[p].price_id === priceId) || 'free'
      db.prepare('UPDATE users SET plan = ? WHERE stripe_customer_id = ?').run(plan, session.customer)
      console.log(`[billing] ${session.customer} → ${plan}`)
      break
    }

    case 'customer.subscription.updated': {
      const sub     = event.data.object
      const priceId = sub.items.data[0].price.id
      const plan    = Object.keys(PLANS).find(p => PLANS[p].price_id === priceId) || 'free'
      db.prepare('UPDATE users SET plan = ? WHERE stripe_customer_id = ?').run(plan, sub.customer)
      break
    }

    case 'customer.subscription.deleted': {
      /* subscription canceled — back to free */
      db.prepare('UPDATE users SET plan = ? WHERE stripe_customer_id = ?')
        .run('free', event.data.object.customer)
      break
    }
  }

  res.json({ received: true })
}

module.exports = { router, webhookHandler }
