// Equipe: quem entra no painel e com qual papel.
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button, ErrorNote, Field, Input, Select, Sheet, Spinner, Toggle } from '../components/ui'
import { api } from '../lib/api'
import type { Role, User } from '../lib/types'

const roleLabel: Record<Role, string> = { owner: 'Dono', attendant: 'Atendente' }

export default function TeamPage() {
  const [users, setUsers] = useState<User[] | null>(null)
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState<User | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api<User[]>('/api/admin/users').then(setUsers).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const patch = async (u: User, body: Partial<User>) => {
    setError(null)
    try { await api(`/api/admin/users/${u.id}`, { method: 'PATCH', json: body }); load() }
    catch (e) { setError((e as Error).message) }
  }

  if (!users) return error ? <div className="p-5"><ErrorNote>{error}</ErrorNote></div> : <Spinner />
  return (
    <div className="mx-auto max-w-3xl px-5 py-6 lg:px-8">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.9rem] uppercase">Equipe</h1>
          <p className="text-ink-2">Atendentes operam pedidos e marcam esgotados. Só o dono mexe em preços, bairros e configurações.</p>
        </div>
        <Button variant="brand" onClick={() => setAdding(true)}>Adicionar pessoa</Button>
      </div>
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
      <ul className="mt-6 divide-y divide-line rounded-2xl bg-surface">
        {users.map(u => (
          <li key={u.id} className="flex flex-wrap items-center gap-4 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className={`font-bold ${u.is_active ? '' : 'text-ink-3'}`}>{u.name}</p>
              <p className="text-sm text-ink-2">{u.email}</p>
            </div>
            <Select aria-label="Papel" className="w-36" value={u.role} onChange={e => patch(u, { role: e.target.value as Role })}>
              <option value="attendant">{roleLabel.attendant}</option>
              <option value="owner">{roleLabel.owner}</option>
            </Select>
            <Toggle checked={u.is_active} onChange={v => patch(u, { is_active: v })} label="Ativo" />
            <Button variant="quiet" className="min-h-9" onClick={() => setResetting(u)}>Trocar senha</Button>
          </li>
        ))}
      </ul>
      {resetting && <ResetPassword user={resetting} onClose={() => setResetting(null)} />}
      {adding && <AddUser onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load() }} />}
    </div>
  )
}

function ResetPassword({ user, onClose }: { user: User; onClose: () => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setError(null)
    try { await api(`/api/admin/users/${user.id}`, { method: 'PATCH', json: { password } }); onClose() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet open onClose={onClose} title={`Nova senha para ${user.name}`}
      footer={<Button type="submit" form="reset-password" variant="brand" busy={busy} disabled={password.length < 8}>Trocar senha</Button>}>
      <form id="reset-password" onSubmit={save} className="grid gap-4">
        <Field label="Nova senha" hint="Mínimo 8 caracteres.">
          <Input type="text" autoComplete="off" value={password} onChange={e => setPassword(e.target.value)} />
        </Field>
        <ErrorNote>{error}</ErrorNote>
      </form>
    </Sheet>
  )
}

function AddUser({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: '', email: '', password: '', role: 'attendant' as Role })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true); setError(null)
    try { await api('/api/admin/users', { method: 'POST', json: f }); onSaved() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Sheet open onClose={onClose} title="Adicionar pessoa" footer={<Button variant="brand" busy={busy} onClick={save}>Criar acesso</Button>}>
      <div className="grid gap-4">
        <Field label="Nome"><Input value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="E-mail (login)"><Input type="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Senha inicial" hint="Mínimo 8 caracteres."><Input type="text" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></Field>
        <Field label="Papel">
          <Select value={f.role} onChange={e => setF({ ...f, role: e.target.value as Role })}>
            <option value="attendant">Atendente</option>
            <option value="owner">Dono</option>
          </Select>
        </Field>
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Sheet>
  )
}
