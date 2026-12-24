// Login do painel. Depois de entrar, volta para a página que a pessoa tentou abrir.
import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import { BrandMark } from '../components/BrandMark'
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
    <div className="grid min-h-dvh place-items-center px-5 py-10">
      <form onSubmit={submit} className="w-full max-w-sm rounded-[28px] bg-surface p-7 shadow-card">
        <BrandMark width={150} className="text-metal" />
        <h1 className="mt-5 text-[1.9rem] uppercase">Painel</h1>
        <p className="mt-1 text-ink-2">Entre para receber os pedidos.</p>
        <div className="mt-6 grid gap-4">
          <Field label="E-mail"><Input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required /></Field>
          <Field label="Senha"><Input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
          <ErrorNote>{error}</ErrorNote>
          <Button variant="primary" type="submit" busy={busy} className="min-h-12">Entrar</Button>
        </div>
      </form>
    </div>
  )
}
