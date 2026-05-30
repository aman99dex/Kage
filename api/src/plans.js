const PLANS = {
  free: {
    name:       'Free',
    price:      0,
    max_keys:   1,
    rate_limit: 100,
    price_id:   null,
  },
  pro: {
    name:       'Pro',
    price:      29,
    max_keys:   5,
    rate_limit: 500,
    price_id:   process.env.STRIPE_PRO_PRICE_ID,
  },
  business: {
    name:       'Business',
    price:      99,
    max_keys:   20,
    rate_limit: 2000,
    price_id:   process.env.STRIPE_BUSINESS_PRICE_ID,
  },
}

module.exports = PLANS
