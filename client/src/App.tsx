import Sales from './sales/Sales'
import Finance from './finance/Finance.jsx'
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
    setError('')

    if (!supabase) {
      setError('Supabase is not configured')
      return
    }

    const result = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (result.error) {
      setError(result.error.message)
    }
  }

  return (
    <main className="mx-auto max-w-md p-8">
      <h1 className="text-2xl">Sign in</h1>

      <form onSubmit={submit} className="grid gap-3">
        <input
          aria-label="Email"
          type="email"
          value={email}
          onChange={e => setEmail(e.target.value)}
          required
        />

        <input
          aria-label="Password"
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          required
        />

        <button type="submit">Sign in</button>
      </form>

      <p role="alert">{error}</p>
    </main>
  )
}

function Protected({ session }: { session: Session }) {
  const [name, setName] = useState('Loading profile…')
  const [permissions, setPermissions] = useState<string[]>([])
  const [profileError, setProfileError] = useState('')

  useEffect(() => {
    let active = true

    setName('Loading profile…')
    setPermissions([])
    setProfileError('')

    getMe(session.access_token)
      .then(user => {
        if (active) {
          setName(user.fullName)
          setPermissions(user.permissions)
        }
      })
      .catch(error => {
        if (active) {
          setName('Profile unavailable')
          setPermissions([])

          setProfileError(
            error instanceof Error
              ? error.message
              : 'Could not load your profile'
          )
        }
      })

    return () => {
      active = false
    }
  }, [session.access_token])

  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl">VHIR ERP</h1>

      <p>{name}</p>

      {profileError && (
        <p role="alert">
          Profile API error: {profileError}
        </p>
      )}

      {!profileError && permissions.includes('customers.read') && permissions.includes('products.read') && permissions.includes('invoices.read') && <Link className="block underline" to="/sales">
          Sales and billing
        </Link>}
      {!profileError && permissions.includes('finance.read') && <Link className="block underline" to="/finance">
          Finance
        </Link>}

      <button
        onClick={() => void supabase?.auth.signOut()}
      >
        Sign out
      </button>
    </main>
  )
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let active = true

    const subscription =
      supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (active) {
          setSession(nextSession)
          setLoading(false)
        }
      })

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (active) {
          if (error) {
            console.error('Session restore error:', error.message)
          }

          setSession(data.session)
          setLoading(false)
        }
      })
      .catch(error => {
        if (active) {
          console.error('Session restore failed:', error)
          setLoading(false)
        }
      })

    return () => {
      active = false
      subscription.data.subscription.unsubscribe()
    }
  }, [])

  if (loading) {
    return <p>Restoring session…</p>
  }

  if (!supabase) {
    return <p>Supabase is not configured. Check your client environment variables.</p>
  }

  return (
    <Routes>
      <Route
        path="/sales"
        element={
          session ? (
            <Sales
              key={session.user.id}
              token={session.access_token}
              signOut={() => void supabase?.auth.signOut()}
            />
          ) : (
            <Navigate to="/sign-in" replace />
          )
        }
      />

      <Route
        path="/finance"
        element={
          session ? (
            <Finance token={session.access_token} />
          ) : (
            <Navigate to="/sign-in" replace />
          )
        }
      />

      <Route
        path="/sign-in"
        element={
          session ? (
            <Navigate to="/" replace />
          ) : (
            <SignIn />
          )
        }
      />

      <Route
        path="/"
        element={
          session ? (
            <Protected session={session} />
          ) : (
            <Navigate to="/sign-in" replace />
          )
        }
      />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
