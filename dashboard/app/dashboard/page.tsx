'use client'

import { Suspense, useState, useEffect, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { apiFetch } from '@/lib/api'

type Key = {
  id: number
  key: string
  name: string
  rate_limit: number
  active: number
  created_at: string
}

type Usage = {
  key: string
  requests: number
  prompt_tokens: number
  completion_tokens: number
}

type BillingStatus = {
  plan: string
  name: string
  price: number
  max_keys: number
  rate_limit: number
}

const PLAN_BADGE: Record<string, string> = {
  free:     'bg-gray-100 text-gray-600',
  pro:      'bg-blue-100 text-blue-700',
  business: 'bg-purple-100 text-purple-700',
}

export default function DashboardPage() {
  return <Suspense><Dashboard /></Suspense>
}

function Dashboard() {
  const router       = useRouter()
  const searchParams = useSearchParams()
  const [ready, setReady]         = useState(false)
  const [loading, setLoading]     = useState(true)
  const [email, setEmail]         = useState('')
  const [keys, setKeys]           = useState<Key[]>([])
  const [usage, setUsage]         = useState<Usage[]>([])
  const [billing, setBilling]     = useState<BillingStatus | null>(null)
  const [newName, setNewName]     = useState('')
  const [newLimit, setNewLimit]   = useState('100')
  const [creating, setCreating]   = useState(false)
  const [showForm, setShowForm]   = useState(false)
  const [error, setError]         = useState('')
  const [upgraded, setUpgraded]   = useState('')

  const load = useCallback(async () => {
    try {
      const [k, u, b] = await Promise.all([
        apiFetch('/keys'),
        apiFetch('/usage'),
        apiFetch('/billing/status'),
      ])
      setKeys(k)
      setUsage(u)
      setBilling(b)
    } catch {
      router.push('/login')
    } finally {
      setLoading(false)
    }
  }, [router])

  useEffect(() => {
    const token = localStorage.getItem('token')
    if (!token) { router.push('/login'); return }
    try {
      const payload = JSON.parse(atob(token.split('.')[1]))
      setEmail(payload.email)
    } catch {}
    setReady(true)
    const plan = searchParams.get('upgraded')
    if (plan) setUpgraded(plan)
    load()
  }, [load, router, searchParams])

  function logout() {
    localStorage.removeItem('token')
    router.push('/login')
  }

  async function createKey(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setCreating(true)
    try {
      await apiFetch('/keys', {
        method: 'POST',
        body: JSON.stringify({ name: newName, rate_limit: parseInt(newLimit) }),
      })
      setNewName('')
      setNewLimit(String(billing?.rate_limit ?? 100))
      setShowForm(false)
      load()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setCreating(false)
    }
  }

  async function revokeKey(id: number) {
    if (!confirm('Revoke this key? It will stop working immediately.')) return
    await apiFetch(`/keys/${id}`, { method: 'DELETE' })
    load()
  }

  async function checkout(plan: string) {
    try {
      const { url } = await apiFetch('/billing/checkout', {
        method: 'POST',
        body: JSON.stringify({ plan }),
      })
      window.location.href = url
    } catch (err: any) {
      setError(err.message)
    }
  }

  async function openPortal() {
    try {
      const { url } = await apiFetch('/billing/portal', { method: 'POST' })
      window.location.href = url
    } catch (err: any) {
      setError(err.message)
    }
  }

  const usageMap = Object.fromEntries(usage.map(u => [u.key, u]))
  if (!ready) return null

  return (
    <div className="min-h-screen">

      {/* header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
        <span className="font-semibold text-lg">kage</span>
        <div className="flex items-center gap-3">
          {billing && (
            <span className={`text-xs font-medium px-2 py-1 rounded-full ${PLAN_BADGE[billing.plan] || PLAN_BADGE.free}`}>
              {billing.name}
            </span>
          )}
          <span className="text-sm text-gray-500">{email}</span>
          <button onClick={logout} className="text-sm text-gray-500 hover:text-gray-900">
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10 space-y-8">

        {/* upgrade success banner */}
        {upgraded && (
          <div className="bg-green-50 border border-green-200 rounded-xl px-4 py-3 text-sm text-green-800 flex items-center justify-between">
            <span>🎉 You're now on the <strong className="capitalize">{upgraded}</strong> plan.</span>
            <button onClick={() => setUpgraded('')} className="text-green-600 hover:text-green-800">✕</button>
          </div>
        )}

        {/* api keys */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-semibold text-base">API Keys</h2>
            <button
              onClick={() => setShowForm(v => !v)}
              className="text-sm bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg transition-colors"
            >
              {showForm ? 'Cancel' : '+ New Key'}
            </button>
          </div>

          {showForm && (
            <form onSubmit={createKey} className="bg-white border border-gray-200 rounded-xl p-4 mb-4 flex gap-3 items-end">
              <div className="flex-1">
                <label className="block text-xs font-medium mb-1">Name</label>
                <input
                  required autoFocus
                  value={newName} onChange={e => setNewName(e.target.value)}
                  placeholder="My Key"
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div className="w-32">
                <label className="block text-xs font-medium mb-1">Req / min</label>
                <input
                  type="number" min="1" max="10000"
                  value={newLimit} onChange={e => setNewLimit(e.target.value)}
                  className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <button
                type="submit" disabled={creating}
                className="bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                {creating ? 'Creating…' : 'Create'}
              </button>
            </form>
          )}

          {error && (
            <p className="text-sm text-red-600 mb-3">{error}</p>
          )}

          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            {loading ? (
              <p className="text-sm text-gray-400 text-center py-8">Loading…</p>
            ) : keys.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8">No keys yet. Create one above.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-gray-100">
                  <tr className="text-left text-xs text-gray-500">
                    <th className="px-4 py-3 font-medium">Key</th>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">Limit</th>
                    <th className="px-4 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {keys.map(k => (
                    <tr key={k.id}>
                      <td className="px-4 py-3 font-mono text-xs text-gray-600">
                        {k.key.slice(0, 18)}…
                      </td>
                      <td className="px-4 py-3 text-gray-800">{k.name}</td>
                      <td className="px-4 py-3 text-gray-500">{k.rate_limit} / min</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => revokeKey(k.id)}
                          className="text-xs text-red-500 hover:text-red-700"
                        >
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* usage */}
        <section>
          <h2 className="font-semibold text-base mb-4">Usage</h2>
          <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
            {loading ? (
              <p className="text-sm text-gray-400 text-center py-8">Loading…</p>
            ) : keys.length === 0 ? (
              <p className="text-sm text-gray-500 text-center py-8">No usage data yet.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="border-b border-gray-100">
                  <tr className="text-left text-xs text-gray-500">
                    <th className="px-4 py-3 font-medium">Key</th>
                    <th className="px-4 py-3 font-medium">Requests</th>
                    <th className="px-4 py-3 font-medium">Prompt tokens</th>
                    <th className="px-4 py-3 font-medium">Completion tokens</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {keys.map(k => {
                    const u = usageMap[k.key] || { requests: 0, prompt_tokens: 0, completion_tokens: 0 }
                    return (
                      <tr key={k.id}>
                        <td className="px-4 py-3 font-mono text-xs text-gray-600">
                          {k.key.slice(0, 18)}…
                        </td>
                        <td className="px-4 py-3">{u.requests.toLocaleString()}</td>
                        <td className="px-4 py-3">{u.prompt_tokens.toLocaleString()}</td>
                        <td className="px-4 py-3">{u.completion_tokens.toLocaleString()}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>

        {/* billing */}
        <section>
          <h2 className="font-semibold text-base mb-4">Billing</h2>
          <div className="grid grid-cols-3 gap-4">

            {[
              { key: 'free',     label: 'Free',     price: '$0',  keys: '1 key',   limit: '100 req/min' },
              { key: 'pro',      label: 'Pro',      price: '$29', keys: '5 keys',  limit: '500 req/min' },
              { key: 'business', label: 'Business', price: '$99', keys: '20 keys', limit: '2000 req/min' },
            ].map(tier => {
              const current = billing?.plan === tier.key
              return (
                <div
                  key={tier.key}
                  className={`bg-white border rounded-xl p-4 flex flex-col gap-3 ${current ? 'border-blue-500 ring-1 ring-blue-500' : 'border-gray-200'}`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-sm">{tier.label}</span>
                      {current && <span className="text-xs text-blue-600 font-medium">Current</span>}
                    </div>
                    <p className="text-2xl font-bold">{tier.price}<span className="text-sm font-normal text-gray-500">/mo</span></p>
                  </div>
                  <ul className="text-xs text-gray-600 space-y-1">
                    <li>{tier.keys}</li>
                    <li>{tier.limit}</li>
                  </ul>
                  {current && tier.key !== 'free' && (
                    <button
                      onClick={openPortal}
                      className="text-xs text-gray-500 hover:text-gray-700 underline mt-auto"
                    >
                      Manage subscription
                    </button>
                  )}
                  {!current && tier.key !== 'free' && (
                    <button
                      onClick={() => checkout(tier.key)}
                      className="text-sm bg-blue-600 hover:bg-blue-700 text-white font-medium py-1.5 rounded-lg transition-colors mt-auto"
                    >
                      Upgrade
                    </button>
                  )}
                </div>
              )
            })}

          </div>
        </section>

      </main>
    </div>
  )
}
