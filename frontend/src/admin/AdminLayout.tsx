// Moldura do painel: menu e páginas. O menu esconde o que é só do dono.
import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { StoreLogo } from '../components/BrandMark'
import { useConfirm } from '../components/ConfirmDialog'
import { CloseButton, ErrorNote, Toggle } from '../components/ui'
import { api } from '../lib/api'
import type { StoreSettings } from '../lib/types'
import { useAuth } from './auth'

/** A loja carregada pelo menu, para a página de configurações não trabalhar com uma cópia velha. */
export interface StoreContext { store: StoreSettings | null; setStore: (s: StoreSettings) => void }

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

/**
 * Menu lateral escuro no computador (onde o painel fica aberto o turno todo);
 * no celular vira uma barra no topo com o menu rolando de lado.
 */
export default function AdminLayout() {
  const { user, logout } = useAuth()
  const confirm = useConfirm()
  const [store, setStore] = useState<StoreSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { api<StoreSettings>('/api/admin/store').then(setStore).catch(e => setError(e.message)) }, [])

  const toggle = async (v: boolean) => {
    if (!v && !await confirm({ title: 'Fechar a loja?', message: 'Clientes não vão conseguir fazer pedidos até você abrir de novo.', action: 'Fechar a loja' })) return
    setBusy(true); setError(null)
    try { setStore(await api<StoreSettings>('/api/admin/store/open', { method: 'POST', json: { is_open: v } })) }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }

  const open = store?.is_open

  return (
    <div className="min-h-dvh lg:flex">
      <aside className="sticky top-0 z-30 flex shrink-0 flex-col bg-side text-white lg:h-dvh lg:w-60 lg:px-3 lg:py-5">
        <div className="flex items-center gap-3 px-4 pt-3 lg:px-2 lg:pt-0 lg:pb-6">
          <StoreLogo url={store?.logo_url ?? null} size="sm" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="truncate font-bold">{store?.name ?? 'Painel'}</p>
            <p className="text-[13px] text-white/60">Painel da loja</p>
          </div>
          <button onClick={logout} className="min-h-11 px-2 text-sm text-white/70 hover:text-white lg:hidden">Sair</button>
        </div>

        <nav aria-label="Painel" className="flex gap-1 overflow-x-auto px-3 py-3 [scrollbar-width:none] lg:flex-col lg:overflow-visible lg:p-0">
          {LINKS.filter(l => !l.owner || user?.role === 'owner').map(l => (
            <NavLink key={l.to} to={l.to} end={l.end}
              className={({ isActive }) => `flex min-h-11 shrink-0 items-center rounded-xl px-3.5 text-[15px] transition ${
                isActive ? 'bg-white/12 font-bold text-white' : 'text-white/70 hover:bg-white/6 hover:text-white'}`}>
              {l.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden lg:mt-auto lg:grid lg:gap-3">
          {store && (
            <div className={`rounded-2xl px-3 py-1 ${open ? 'bg-white/6' : 'bg-danger/25'}`}>
              <Toggle checked={!!open} onChange={toggle} disabled={busy} label={open ? 'Recebendo pedidos' : 'Loja fechada'} />
            </div>
          )}
          <div className="flex items-center justify-between gap-2 px-2 text-sm">
            <span className="truncate text-white/70">{user?.name}</span>
            <button onClick={logout} className="min-h-11 shrink-0 text-white/70 hover:text-white">Sair</button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* No celular o interruptor da loja fica no topo do conteúdo (o menu lateral vira barra) */}
        {store && (
          <div className={`flex items-center justify-between gap-3 px-5 lg:hidden ${open ? 'bg-surface' : 'bg-danger-soft'}`}>
            <Toggle checked={!!open} onChange={toggle} disabled={busy} label={open ? 'Recebendo pedidos' : 'Loja fechada'} />
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 px-5 pt-4 lg:px-8">
            <div className="min-w-0 flex-1"><ErrorNote>{error}</ErrorNote></div>
            <CloseButton onClick={() => setError(null)} />
          </div>
        )}
        <Outlet context={{ store, setStore } satisfies StoreContext} />
      </div>
    </div>
  )
}
