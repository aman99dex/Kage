const router = require('express').Router()
const fs     = require('fs')
const path   = require('path')
const db     = require('../db')
const auth   = require('../middleware/auth')

router.use(auth)

/*
 * Parse kage.log line by line. Each line looks like:
 *   2024-01-15T10:30:00Z key=kage-xxx prompt=10 completion=24 total=34
 *
 * We aggregate per key. For large log files this would be a streaming
 * parser — for now readFileSync is fine up to a few hundred MB.
 */
function parseLog() {
    const logPath = process.env.LOG_PATH || '../proxy/kage.log'
    const resolved = path.resolve(__dirname, '../../', logPath)
    if (!fs.existsSync(resolved)) return {}

    const usage = {}
    const lines = fs.readFileSync(resolved, 'utf8').split('\n').filter(Boolean)

    for (const line of lines) {
        const key        = line.match(/key=(\S+)/)?.[1]
        const prompt     = parseInt(line.match(/prompt=(\d+)/)?.[1]     || '0')
        const completion = parseInt(line.match(/completion=(\d+)/)?.[1] || '0')
        if (!key) continue

        if (!usage[key]) usage[key] = { prompt_tokens: 0, completion_tokens: 0, requests: 0 }
        usage[key].prompt_tokens     += prompt
        usage[key].completion_tokens += completion
        usage[key].requests++
    }
    return usage
}

/* GET /usage — all keys owned by this user */
router.get('/', (req, res) => {
    const userKeys = db.prepare('SELECT key FROM api_keys WHERE user_id = ?')
                       .all(req.user.id)
                       .map(r => r.key)

    const log    = parseLog()
    const result = userKeys.map(key => ({
        key,
        ...( log[key] || { prompt_tokens: 0, completion_tokens: 0, requests: 0 } )
    }))

    res.json(result)
})

/* GET /usage/:key — single key breakdown */
router.get('/:key', (req, res) => {
    const owned = db.prepare('SELECT id FROM api_keys WHERE key = ? AND user_id = ?')
                    .get(req.params.key, req.user.id)
    if (!owned) return res.status(404).json({ error: 'Key not found' })

    const log  = parseLog()
    const data = log[req.params.key] || { prompt_tokens: 0, completion_tokens: 0, requests: 0 }
    res.json({ key: req.params.key, ...data })
})

module.exports = router
