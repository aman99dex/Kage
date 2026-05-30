const router  = require('express').Router()
const bcrypt  = require('bcryptjs')
const jwt     = require('jsonwebtoken')
const db      = require('../db')

router.post('/signup', (req, res) => {
    const { email, password } = req.body
    if (!email || !password) return res.status(400).json({ error: 'email and password required' })
    if (password.length < 8)  return res.status(400).json({ error: 'password must be 8+ chars' })

    /*
     * bcrypt cost factor 10: takes ~100ms to hash.
     * Slow by design — makes brute-force attacks impractical.
     * Never store plain passwords.
     */
    const hash = bcrypt.hashSync(password, 10)

    try {
        const user = db.prepare('INSERT INTO users (email, password) VALUES (?, ?) RETURNING id, email, created_at')
                       .get(email, hash)
        const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '7d' })
        res.status(201).json({ token, user })
    } catch (e) {
        if (e.message.includes('UNIQUE')) return res.status(409).json({ error: 'Email already registered' })
        throw e
    }
})

router.post('/login', (req, res) => {
    const { email, password } = req.body
    if (!email || !password) return res.status(400).json({ error: 'email and password required' })

    const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email)
    if (!user || !bcrypt.compareSync(password, user.password)) {
        return res.status(401).json({ error: 'Invalid credentials' })
    }

    const token = jwt.sign({ id: user.id, email: user.email }, process.env.JWT_SECRET, { expiresIn: '7d' })
    res.json({ token, user: { id: user.id, email: user.email } })
})

module.exports = router
