import Sales from './sales/Sales'
import Finance from './finance/Finance'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './services/supabase'
import { getMe } from './services/api'

function SignIn() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) { setError('Supabase is not configured'); return }
    const result = await supabase.auth.signInWithPassword({ email, password })
    setError(result.error?.message ?? '')
  }
  return <main className="mx-auto max-w-md p-8"><h1 className="text-2xl">Sign in</h1><form onSubmit={submit} className="grid gap-3"><input aria-label="Email" type="email" value={email} onChange={e => setEmail(e.target.value)} required /><input aria-label="Password" type="password" value={password} onChange={e => setPassword(e.target.value)} required /><button type="submit">Sign in</button></form><p role="alert">{error}</p></main>
}

function Protected({ session }: { session: Session }) {
  const [name, setName] = useState('Loading…')
  useEffect(() => { let active = true; getMe(session.access_token).then(user => { if (active) setName(user.fullName) }).catch(async () => { if (active) { setName('Access denied'); await supabase?.auth.signOut() } }); return () => { active = false } }, [session.access_token])
  return <main className="mx-auto max-w-2xl p-8"><h1 className="text-2xl">VHIR ERP</h1><p>{name}</p><Link className="block underline" to="/sales">Sales and billing</Link><Link className="block underline" to="/finance">Finance dashboard</Link><button onClick={() => void supabase?.auth.signOut()}>Sign out</button></main>
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    const subscription = supabase?.auth.onAuthStateChange((_event, next) => { setSession(next); setLoading(false) })
    void supabase?.auth.getSession().then(({ data }) => { setSession(data.session); setLoading(false) })
    if (!supabase) setLoading(false)
    return () => subscription?.data.subscription.unsubscribe()
  }, [])
  if (loading) return <p>Restoring session…</p>
  return <Routes><Route path="/sales" element={session ? <Sales key={session.user.id} token={session.access_token} signOut={() => void supabase?.auth.signOut()} /> : <Navigate to="/sign-in" replace />} /><Route path="/finance" element={session ? <Finance key={session.user.id} token={session.access_token} signOut={() => void supabase?.auth.signOut()} /> : <Navigate to="/sign-in" replace />} /><Route path="/sign-in" element={session ? <Navigate to="/" replace /> : <SignIn />} /><Route path="/" element={session ? <Protected session={session} /> : <Navigate to="/sign-in" replace />} /><Route path="*" element={<Navigate to="/" replace />} /></Routes>
}
