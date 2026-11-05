import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, ErrorNote, Field, Input } from '../components/ui'
import { useAuth } from './auth'

export default function LoginPage() {
  const { user, login } = useAuth()
  const nav = useNavigate()
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/painel'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={from} replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await login(email, password); nav(from, { replace: true }) }
    catch (err) { setError((err as Error).message) }
    finally { setBusy(false) }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-brand px-5">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-surface p-7">
        <h1 className="text-2xl font-extrabold">Painel da loja</h1>
        <p className="mt-1 text-ink-2">Entre para receber os pedidos.</p>
        <div className="mt-6 grid gap-4">
          <Field label="E-mail"><Input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required /></Field>
          <Field label="Senha"><Input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
          <ErrorNote>{error}</ErrorNote>
          <Button variant="brand" type="submit" busy={busy}>Entrar</Button>
        </div>
      </form>
    </div>
  )
}
