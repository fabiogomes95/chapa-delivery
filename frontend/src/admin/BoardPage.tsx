// Quadro de pedidos em andamento, atualizado ao vivo e com aviso sonoro.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, CloseButton, ErrorNote, Spinner } from '../components/ui'
import { api, getToken } from '../lib/api'
import { minutesSince, money, staffStatusOne } from '../lib/format'
import type { AdminOrder, OrderStatus, StoreSettings } from '../lib/types'
import { ding, soundReady, unlockSound } from './alert'
import OrderDetail, { nextAction } from './OrderDetail'

const COLUMNS: { title: string; statuses: OrderStatus[] }[] = [
  { title: 'Novos', statuses: ['received'] },
  { title: 'Em preparo', statuses: ['accepted', 'preparing'] },
  { title: 'Prontos', statuses: ['ready'] },
  { title: 'Em rota', statuses: ['out_for_delivery'] },
]

export default function BoardPage() {
  const [orders, setOrders] = useState<AdminOrder[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Separado do erro de carga: a recarga que vem logo depois não pode apagar o aviso.
  const [actionError, setActionError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [sound, setSound] = useState(soundReady())
  const [live, setLive] = useState(false)
  const [storeName, setStoreName] = useState('')
  const [fakePix, setFakePix] = useState(false)
  const [showClosed, setShowClosed] = useState(false)
  const [, tick] = useState(0)
  const busyIds = useRef(new Set<string>())

  // Pedidos que esta tela já viu na fila; null até a primeira carga.
  const known = useRef<Set<string> | null>(null)

  // O aviso sai da lista, e não do evento: se o tempo real cair, a recarga de 30s ainda toca.
  const announce = useCallback((list: AdminOrder[]) => {
    const waiting = list.filter(o => o.status === 'received').map(o => o.id)
    const arrived = known.current ? waiting.filter(id => !known.current!.has(id)) : []
    known.current = new Set([...(known.current ?? []), ...waiting])
    if (!arrived.length) return
    ding()
    setFresh(prev => new Set([...prev, ...arrived]))
  }, [])

  const load = useCallback(async () => {
    try { const list = await api<AdminOrder[]>('/api/admin/orders/board'); setOrders(list); announce(list); setError(null) }
    catch (e) { setError((e as Error).message) }
  }, [announce])

  useEffect(() => {
    load()
    api<StoreSettings>('/api/admin/store').then(s => setStoreName(s.name)).catch(() => {})
    api<{ payment_provider: string }>('/api/admin/info').then(i => setFakePix(i.payment_provider === 'fake')).catch(() => {})
  }, [load])

  // Tempo real: SSE do backend. Polling a cada 30s como rede de segurança.
  useEffect(() => {
    let es: EventSource
    let retry: ReturnType<typeof setTimeout>
    const connect = () => {
      es = new EventSource(`/api/admin/events?token=${encodeURIComponent(getToken() ?? '')}`)
      // Recarrega ao conectar: o que chegou com a conexão caída não é reenviado.
      es.onopen = () => { setLive(true); load() }
      es.onerror = () => {
        setLive(false)
        // O navegador só reconecta sozinho em queda de rede; se o servidor respondeu erro, desiste.
        if (es.readyState === EventSource.CLOSED) { clearTimeout(retry); retry = setTimeout(connect, 5000) }
      }
      es.onmessage = () => { load() }
    }
    connect()
    const poll = setInterval(load, 30000)
    const clock = setInterval(() => tick(t => t + 1), 30000)
    return () => { es.close(); clearTimeout(retry); clearInterval(poll); clearInterval(clock) }
  }, [load])

  const newCount = orders?.filter(o => o.status === 'received').length ?? 0
  useEffect(() => { document.title = newCount ? `(${newCount}) Pedidos novos` : 'Painel' }, [newCount])

  const replace = (o: AdminOrder) => setOrders(prev => prev?.map(x => (x.id === o.id ? o : x)) ?? null)

  const advance = async (o: AdminOrder) => {
    const next = nextAction(o)
    if (!next || busyIds.current.has(o.id)) return
    busyIds.current.add(o.id)
    setActionError(null)
    try {
      replace(await api<AdminOrder>(`/api/admin/orders/${o.id}/status`, { method: 'POST', json: { status: next.to, version: o.version } }))
      setFresh(prev => { const n = new Set(prev); n.delete(o.id); return n })
    } catch (e) {
      setActionError((e as Error).message)
      load()
    } finally {
      busyIds.current.delete(o.id)
    }
  }

  if (!orders) return error ? <div className="p-5"><ErrorNote>{error}</ErrorNote></div> : <Spinner />

  const awaiting = orders.filter(o => o.status === 'awaiting_payment')
  const closed = orders.filter(o => o.status === 'completed' || o.status === 'cancelled')
  const sel = orders.find(o => o.id === selected) ?? null

  return (
    <div className="px-5 py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-3">
        <h1 className="text-[1.9rem] uppercase">Pedidos</h1>
        <span className={`inline-flex items-center gap-2 text-sm font-bold ${live ? 'text-ok' : 'text-danger'}`}
          title={live ? 'Pedidos novos aparecem sozinhos' : 'A lista atualiza a cada 30s enquanto reconecta'}>
          <span className={`size-2 rounded-full ${live ? 'bg-ok animate-pulse' : 'bg-danger'}`} aria-hidden />
          {live ? 'Ao vivo' : 'Reconectando…'}
        </span>
        <span className="flex-1" />
        {!sound && (
          <Button variant="primary" onClick={async () => { setSound(await unlockSound()); ding() }}>
            Ativar som de pedido novo
          </Button>
        )}
        {awaiting.length > 0 && (
          <span className="text-sm text-ink-2">
            {awaiting.length} aguardando Pix:{' '}
            {awaiting.map(o => (
              <button key={o.id} onClick={() => setSelected(o.id)} className="tabular mr-2 font-bold text-brand underline">#{o.code}</button>
            ))}
          </span>
        )}
      </div>

      {error && <div className="mb-5"><ErrorNote>A lista pode estar desatualizada. {error}</ErrorNote></div>}

      <div className="grid items-start gap-5 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(col => {
          const list = orders
            .filter(o => col.statuses.includes(o.status))
            .sort((a, b) => +new Date(a.received_at ?? a.created_at) - +new Date(b.received_at ?? b.created_at))
          return (
            <section key={col.title} className="flex flex-col">
              <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-bold tracking-[0.08em] text-ink-2 uppercase">
                {col.title}
                <span className={`tabular grid h-6 min-w-6 place-items-center rounded-full px-1.5 text-[13px] tracking-normal ${
                  list.length ? 'bg-metal text-metal-ink' : 'bg-surface-2 text-ink-2'}`}>{list.length}</span>
              </h2>
              <div className="grid gap-3">
                {list.map(o => (
                  <OrderCard key={o.id} order={o} isNew={fresh.has(o.id)} onOpen={() => setSelected(o.id)} onAdvance={() => advance(o)} />
                ))}
                {list.length === 0 && <p className="rounded-[20px] border border-dashed border-line px-4 py-8 text-center text-sm text-ink-2">Nada aqui.</p>}
              </div>
            </section>
          )
        })}
      </div>

      {closed.length > 0 && (
        <section className="mt-8">
          <button onClick={() => setShowClosed(v => !v)} className="min-h-11 font-bold text-brand">
            {showClosed ? 'Esconder' : 'Mostrar'} encerrados hoje ({closed.length})
          </button>
          {showClosed && (
            <ul className="mt-3 divide-y divide-line overflow-hidden rounded-[20px] bg-surface shadow-card">
              {closed.map(o => (
                <li key={o.id}>
                  <button onClick={() => setSelected(o.id)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-surface-2">
                    <span className="tabular w-16 font-bold">#{o.code}</span>
                    <span className="flex-1 truncate">{o.customer_name}</span>
                    <span className={`text-sm ${o.status === 'cancelled' ? 'text-danger' : 'text-ok'}`}>{staffStatusOne[o.status]}</span>
                    <span className="tabular w-24 text-right">{money(o.total)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {actionError && (
        <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-lg items-center gap-2 rounded-2xl bg-surface p-2 ring-1 ring-danger/40">
          <div className="min-w-0 flex-1"><ErrorNote>{actionError}</ErrorNote></div>
          <CloseButton onClick={() => setActionError(null)} />
        </div>
      )}

      {sel && (
        <OrderDetail order={sel} storeName={storeName} fakePix={fakePix}
          onClose={() => setSelected(null)} onChange={o => { replace(o); setFresh(p => { const n = new Set(p); n.delete(o.id); return n }) }} />
      )}
    </div>
  )
}

function OrderCard({ order: o, isNew, onOpen, onAdvance }: { order: AdminOrder; isNew: boolean; onOpen: () => void; onAdvance: () => void }) {
  const since = minutesSince(o.received_at ?? o.created_at)
  // o cartão "envelhece": dentro do prazo → normal; passou de 75% → relógio dourado; passou do prazo → anel vermelho
  const late = since > o.estimated_minutes
  const warn = !late && since > o.estimated_minutes * 0.75
  const next = nextAction(o)
  const summary = o.items.map(i => `${i.quantity}× ${i.name}`).join(', ')
  const paid = o.payment_status === 'paid'

  return (
    <article className={`rounded-[20px] bg-surface p-3.5 shadow-card ${isNew ? 'card-new' : ''} ${late ? 'ring-2 ring-danger' : ''}`}>
      <button onClick={onOpen} className="block w-full text-left">
        <div className="flex items-baseline justify-between gap-2">
          <span className="tabular font-display text-[1.7rem] leading-none">#{o.code}</span>
          <span className={`tabular text-[13px] font-bold ${late ? 'text-danger' : warn ? 'text-brand' : 'text-ink-2'}`}>
            {late ? `atrasado ${since - o.estimated_minutes} min` : `há ${since} min`}
          </span>
        </div>
        <p className="mt-2 truncate font-bold">{o.customer_name}</p>
        <p className="mt-0.5 line-clamp-2 text-sm text-ink-2">{summary}</p>
        {o.notes && <p className="mt-1 truncate text-sm text-brand">“{o.notes}”</p>}
        <div className="mt-2.5 flex flex-wrap gap-1.5 text-[12.5px] font-bold">
          <span className="rounded-full bg-surface-2 px-2.5 py-1">{o.fulfillment === 'delivery' ? `Entrega · ${o.zone_name}` : 'Retirada'}</span>
          <span className={`tabular rounded-full px-2.5 py-1 ${paid ? 'bg-ok-soft text-ok' : 'bg-brand-soft text-brand'}`}>
            {paid ? `Pago · ${money(o.total)}` : `Cobrar ${money(o.total)}`}
          </span>
        </div>
      </button>
      {next && <Button variant={o.status === 'received' ? 'primary' : 'ghost'} className="mt-3 w-full" onClick={onAdvance}>{next.label}</Button>}
    </article>
  )
}
