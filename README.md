# kage

An AI API gateway written in C. Sits invisibly between your application and OpenAI, adding authentication, rate limiting, cost tracking, and a management dashboard — with sub-millisecond overhead.

```
Your App  →  kage (port 8080)  →  OpenAI API
               ↓
          Auth • Rate limits • Usage logs
               ↓
          Dashboard + Billing
```

---

## Why kage

Every developer building on OpenAI eventually runs into the same problems:

- **No key management** — one API key for everything, shared across the team
- **Surprise bills** — no per-user spending limits or visibility
- **No audit trail** — can't see who called what model when
- **Vendor lock-in risk** — keys scattered across codebases

kage solves all of this. Point your existing OpenAI SDK at `localhost:8080` instead of `api.openai.com`. kage handles the rest.

The core proxy is written in C — not Python, not Node. That means **< 0.5ms overhead per request** compared to 5-15ms for alternatives like Helicone or LiteLLM. At scale, across thousands of API calls, that compounds.

---

## What it does

### For developers using your API
Your customers replace:
```
https://api.openai.com/v1/chat/completions
Authorization: Bearer sk-openai-key
```
with:
```
https://your-domain.com/v1/chat/completions
Authorization: Bearer kage-their-key
```

They never see your real OpenAI key. You see everything they do.

### For you (the operator)

- **Issue keys** via the dashboard or API — revoke instantly if abused
- **Rate limit** per key — 100, 500, or 2000 requests/minute depending on plan
- **Track usage** — prompt tokens, completion tokens, requests per key
- **Bill customers** — Stripe-powered Free / Pro / Business tiers built in
- **Zero downtime key reload** — add or revoke keys without restarting the proxy

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        kage stack                           │
│                                                             │
│  proxy/     C server  — accepts HTTP on :8080               │
│             • verifies Authorization: Bearer kage-xxx       │
│             • checks rate limit (in-memory hash table)      │
│             • opens TLS connection to api.openai.com        │
│             • rewrites Host + Authorization headers         │
│             • streams response back to client               │
│             • logs token usage to kage.log                  │
│                                                             │
│  api/       Node.js   — management API on :3001             │
│             • user signup / login (JWT)                     │
│             • key creation / revocation                     │
│             • reads kage.log → serves usage stats           │
│             • Stripe checkout + webhooks                    │
│             • writes keys.conf + signals proxy to reload    │
│                                                             │
│  dashboard/ Next.js   — customer UI on :3000                │
│             • login / signup                                │
│             • create and revoke keys                        │
│             • view usage per key                            │
│             • upgrade plan via Stripe                       │
└─────────────────────────────────────────────────────────────┘
```

The C proxy is the only thing in the request path. Node and Next.js are management-plane only — a slow dashboard request never affects API latency.

---

## Pricing tiers (built in)

| Plan     | Price    | Keys | Rate limit    |
|----------|----------|------|---------------|
| Free     | $0/mo    | 1    | 100 req/min   |
| Pro      | $29/mo   | 5    | 500 req/min   |
| Business | $99/mo   | 20   | 2000 req/min  |

---

## Getting started

### Prerequisites

- macOS or Linux
- `gcc`, `make`
- `openssl` (Homebrew: `brew install openssl`)
- Node.js 18+
- An OpenAI API key

### 1. Build the proxy

```bash
cd proxy
make
```

### 2. Set up the API

```bash
cd api
cp .env.example .env
# edit .env — set JWT_SECRET to a random string
npm install
```

### 3. Set up the dashboard

```bash
cd dashboard
npm install
```

### 4. Run everything

```bash
# Terminal 1 — C proxy
cd proxy
KAGE_KEYS_FILE=keys.conf KAGE_PID_FILE=kage.pid \
OPENAI_API_KEY=sk-your-key \
./build/kage

# Terminal 2 — Node API
cd api && npm start

# Terminal 3 — Dashboard
cd dashboard && npm run dev
```

Open [http://localhost:3000](http://localhost:3000), sign up, and create your first key.

### 5. Test it

```bash
curl -X POST http://localhost:8080/v1/chat/completions \
  -H "Authorization: Bearer kage-your-key-here" \
  -H "Content-Type: application/json" \
  -d '{"model":"gpt-4o-mini","messages":[{"role":"user","content":"Hello"}]}'
```

---

## Configuration

### Proxy environment variables

| Variable          | Default      | Description                              |
|-------------------|--------------|------------------------------------------|
| `OPENAI_API_KEY`  | —            | Your real OpenAI key (required)          |
| `KAGE_KEYS_FILE`  | `keys.conf`  | Path to key registry file                |
| `KAGE_PID_FILE`   | `kage.pid`   | PID file for zero-downtime key reloads   |
| `KAGE_LOG_FILE`   | `kage.log`   | Usage log path                           |

### API environment variables

See `api/.env.example` for the full list including Stripe keys.

---

## How key reloading works

When a customer creates or revokes a key via the dashboard, the Node API:

1. Writes `keys.conf` with all active keys and their rate limits
2. Reads the proxy's PID from `kage.pid`
3. Sends `SIGHUP` to the proxy

The proxy receives the signal, interrupts `accept()`, and reloads `keys.conf` — without dropping any existing connections or restarting.

---

## Project structure

```
kage/
├── proxy/              C proxy server
│   ├── src/
│   │   ├── main.c      TCP server loop, fork per connection
│   │   ├── router.c    Route parsing and auth gate
│   │   ├── headers.c   HTTP header extraction
│   │   ├── keystore.c  In-memory hash table, rate limiting
│   │   ├── forward.c   TLS forwarding to OpenAI
│   │   └── logger.c    Usage logging (atomic O_APPEND)
│   └── Makefile
│
├── api/                Node.js management API
│   └── src/
│       ├── server.js
│       ├── db.js       SQLite schema
│       ├── plans.js    Pricing tier definitions
│       ├── keys-sync.js  Writes keys.conf + signals proxy
│       └── routes/
│           ├── auth.js
│           ├── keys.js
│           ├── usage.js
│           └── billing.js  Stripe integration
│
├── dashboard/          Next.js customer dashboard
│   └── app/
│       ├── login/
│       ├── signup/
│       └── dashboard/
│
├── TODO.txt            What still needs to be built
└── README.md
```

---

## Enabling Stripe billing

1. Create a Stripe account at [stripe.com](https://stripe.com)
2. Create two products in the Stripe dashboard: **Pro** ($29/mo) and **Business** ($99/mo)
3. Copy the price IDs into `api/.env`
4. Install the [Stripe CLI](https://stripe.com/docs/stripe-cli) and run:
   ```bash
   stripe listen --forward-to localhost:3001/billing/webhook
   ```
5. Copy the webhook signing secret into `api/.env` as `STRIPE_WEBHOOK_SECRET`

---

## Performance

The C proxy adds **< 0.5ms latency** per request. Comparable tools written in Python or Node.js typically add 5-15ms.

For applications that chain multiple API calls (agents, RAG pipelines), the difference compounds:

| Calls in chain | kage overhead | Python proxy overhead |
|----------------|---------------|-----------------------|
| 1              | 0.5ms         | 10ms                  |
| 5              | 2.5ms         | 50ms                  |
| 10             | 5ms           | 100ms                 |

---

## Known limitations

See `TODO.txt` for the full list. Key ones:

- Rate limiting is per-process (fork isolation) — needs Redis for distributed deployments
- Request body buffer is 4096 bytes — large image inputs may be truncated
- No streaming (SSE) support yet — usage parsing is skipped for streamed responses
- SQLite works for development; PostgreSQL recommended for production

---

## License

MIT
