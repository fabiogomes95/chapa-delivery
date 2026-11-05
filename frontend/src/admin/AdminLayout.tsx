import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Toggle } from '../components/ui'
import { api } from '../lib/api'
import type { StoreSettings } from '../lib/types'
import { useAuth } from './auth'

const LINKS = [
  { to: '/painel', label: 'Pedidos', end: true, owner: false },
  { to: '/painel/historico', label: 'Histórico', owner: false },
  { to: '/painel/cardapio', label: 'Cardápio', owner: false },
  { to: '/painel/entrega', label: 'Bairros', owner: true },
  { to: '/painel/cupons', label: 'Cupons', owner: true },
  { to: '/painel/loja', label: 'Loja', owner: true },
  { to: '/painel/equipe', label: 'Equipe', owner: true },
  { to: '/painel/relatorios', label: 'Relatórios', owner: true },
]

export default function AdminLayout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { api<StoreSettings>('/api/admin/store').then(s => setOpen(s.is_open)).catch(() => {}) }, [])

  const toggle = async (v: boolean) => {
    if (!v && !confirm('Fechar a loja? Clientes não vão conseguir fazer pedidos até você abrir de novo.')) return
    setBusy(true)
    try { setOpen((await api<StoreSettings>('/api/admin/store/open', { method: 'POST', json: { is_open: v } })).is_open) }
    finally { setBusy(false) }
  }

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 bg-brand text-white">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-2">
          <span className="font-display text-lg font-extrabold">Painel</span>
          <nav className="flex flex-1 gap-1 overflow-x-auto [scrollbar-width:none]">
            {LINKS.filter(l => !l.owner || user?.role === 'owner').map(l => (
              <NavLink key={l.to} to={l.to} end={l.end}
                className={({ isActive }) => `shrink-0 rounded-lg px-3 py-2 text-sm font-bold ${isActive ? 'bg-white text-brand' : 'text-white/80 hover:bg-white/10'}`}>
                {l.label}
              </NavLink>
            ))}
          </nav>
          {open !== null && (
            <div className={`rounded-xl px-3 ${open ? 'bg-white/10' : 'bg-danger'}`}>
              <Toggle checked={open} onChange={toggle} disabled={busy} label={open ? 'Recebendo pedidos' : 'Loja fechada'} />
            </div>
          )}
          <button onClick={logout} className="text-sm text-white/75 hover:text-white">Sair ({user?.name.split(' ')[0]})</button>
        </div>
      </header>
      <Outlet />
    </div>
  )
}
