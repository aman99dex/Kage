require('dotenv').config()

const express = require('express')
const cors    = require('cors')
const app     = express()

app.use(cors({ origin: process.env.DASHBOARD_URL || 'http://localhost:3000' }))

/*
 * Webhook must receive the raw body so Stripe can verify its signature.
 * Register it BEFORE express.json() which would parse and discard the raw bytes.
 */
const { router: billingRouter, webhookHandler } = require('./routes/billing')
app.post('/billing/webhook', express.raw({ type: 'application/json' }), webhookHandler)

app.use(express.json())

app.use('/auth',    require('./routes/auth'))
app.use('/keys',    require('./routes/keys'))
app.use('/usage',   require('./routes/usage'))
app.use('/billing', billingRouter)

app.get('/health', (_req, res) => res.json({ status: 'ok' }))

app.use((err, _req, res, _next) => {
  console.error(err)
  res.status(500).json({ error: 'Internal server error' })
})

const PORT = process.env.PORT || 3001
app.listen(PORT, () => console.log(`kage api listening on port ${PORT}`))
