const router   = require('express').Router()
const crypto   = require('crypto')
const db       = require('../db')
const auth     = require('../middleware/auth')
const PLANS    = require('../plans')
const { syncKeysFile } = require('../keys-sync')

const generateKey = () => 'kage-' + crypto.randomBytes(16).toString('hex')

/* all key routes require a valid JWT */
router.use(auth)

router.get('/', (req, res) => {
    const keys = db.prepare(`
        SELECT id, key, name, rate_limit, active, created_at
        FROM api_keys WHERE user_id = ? AND active = 1 ORDER BY created_at DESC
    `).all(req.user.id)
    res.json(keys)
})

router.post('/', (req, res) => {
    const user    = db.prepare('SELECT plan FROM users WHERE id = ?').get(req.user.id)
    const plan    = PLANS[user.plan] || PLANS.free
    const keyCount = db.prepare('SELECT COUNT(*) as n FROM api_keys WHERE user_id = ? AND active = 1').get(req.user.id).n

    if (keyCount >= plan.max_keys) {
        return res.status(403).json({
            error: `Your ${user.plan} plan allows ${plan.max_keys} key${plan.max_keys === 1 ? '' : 's'}. Upgrade to create more.`,
            upgrade: true,
        })
    }

    const { name = 'My Key', rate_limit = plan.rate_limit } = req.body
    if (rate_limit < 1 || rate_limit > 10000) {
        return res.status(400).json({ error: 'rate_limit must be between 1 and 10000' })
    }

    const key = generateKey()
    const row = db.prepare(`
        INSERT INTO api_keys (user_id, key, name, rate_limit)
        VALUES (?, ?, ?, ?)
        RETURNING *
    `).get(req.user.id, key, name, rate_limit)

    syncKeysFile()
    res.status(201).json(row)
})

router.delete('/:id', (req, res) => {
    const result = db.prepare(`
        UPDATE api_keys SET active = 0
        WHERE id = ? AND user_id = ?
    `).run(req.params.id, req.user.id)

    if (result.changes === 0) return res.status(404).json({ error: 'Key not found' })
    syncKeysFile()
    res.json({ revoked: true })
})

module.exports = router
