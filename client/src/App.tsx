import { useEffect, useState } from 'react'
import { getHealth } from './services/api'

export default function App() {
  const [status, setStatus] = useState('Checking API…')
  useEffect(() => {
    getHealth().then(() => setStatus('API connected')).catch(() => setStatus('API unavailable'))
  }, [])
  return <main className="mx-auto max-w-2xl p-8 font-sans"><h1 className="text-3xl font-semibold">VHIR ERP</h1><p className="mt-4">Project foundation is ready.</p><p className="mt-2" role="status">{status}</p></main>
}
