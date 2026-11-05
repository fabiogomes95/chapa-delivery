import { useCallback, useEffect, useRef, useState } from 'react'
import { Button, ErrorNote, Spinner } from '../components/ui'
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
  const [selected, setSelected] = useState<string | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const [sound, setSound] = useState(soundReady())
  const [live, setLive] = useState(false)
  const [storeName, setStoreName] = useState('')
  const [fakePix, setFakePix] = useState(false)
  const [showClosed, setShowClosed] = useState(false)
  const [, tick] = useState(0)
  const busyIds = useRef(new Set<string>())

  const load = useCallback(async () => {
    try { setOrders(await api<AdminOrder[]>('/api/admin/orders/board')); setError(null) }
    catch (e) { setError((e as Error).message) }
  }, [])

  useEffect(() => {
    load()
    api<StoreSettings>('/api/admin/store').then(s => setStoreName(s.name)).catch(() => {})
    api<{ payment_provider: string }>('/api/admin/info').then(i => setFakePix(i.payment_provider === 'fake')).catch(() => {})
  }, [load])

  // Tempo real: SSE do backend. Polling a cada 30s como rede de segurança.
  useEffect(() => {
    const es = new EventSource(`/api/admin/events?token=${encodeURIComponent(getToken() ?? '')}`)
    es.onopen = () => setLive(true)
    es.onerror = () => setLive(false)
    es.onmessage = e => {
      try {
        const ev = JSON.parse(e.data) as { type: string; order_id: string }
        if (ev.type === 'order.created') {
          ding()
          setFresh(prev => new Set(prev).add(ev.order_id))
        }
      } catch { /* ignora */ }
      load()
    }
    const poll = setInterval(load, 30000)
    const clock = setInterval(() => tick(t => t + 1), 30000)
    return () => { es.close(); clearInterval(poll); clearInterval(clock) }
  }, [load])

  const newCount = orders?.filter(o => o.status === 'received').length ?? 0
  useEffect(() => { document.title = newCount ? `(${newCount}) Pedidos novos` : 'Painel' }, [newCount])

  const replace = (o: AdminOrder) => setOrders(prev => prev?.map(x => (x.id === o.id ? o : x)) ?? null)

  const advance = async (o: AdminOrder) => {
    const next = nextAction(o)
    if (!next || busyIds.current.has(o.id)) return
    busyIds.current.add(o.id)
    try {
      replace(await api<AdminOrder>(`/api/admin/orders/${o.id}/status`, { method: 'POST', json: { status: next.to, version: o.version } }))
      setFresh(prev => { const n = new Set(prev); n.delete(o.id); return n })
    } catch (e) {
      alert((e as Error).message)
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
    <div className="p-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <span className={`inline-flex items-center gap-2 text-sm ${live ? 'text-ok' : 'text-danger'}`}>
          <span className={`size-2.5 rounded-full ${live ? 'bg-ok' : 'bg-danger'}`} aria-hidden />
          {live ? 'Conectado — pedidos novos aparecem sozinhos' : 'Reconectando… a lista atualiza a cada 30s'}
        </span>
        {!sound && (
          <Button variant="primary" className="min-h-9 text-sm" onClick={() => { setSound(unlockSound()); ding() }}>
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map(col => {
          const list = orders
            .filter(o => col.statuses.includes(o.status))
            .sort((a, b) => +new Date(a.received_at ?? a.created_at) - +new Date(b.received_at ?? b.created_at))
          return (
            <section key={col.title} className="flex min-h-40 flex-col rounded-2xl bg-surface-2 p-3">
              <h2 className="mb-3 flex items-center justify-between px-1 text-lg font-bold">
                {col.title}
                <span className="tabular rounded-full bg-surface px-2.5 text-base">{list.length}</span>
              </h2>
              <div className="grid gap-3">
                {list.map(o => (
                  <OrderCard key={o.id} order={o} isNew={fresh.has(o.id)} onOpen={() => setSelected(o.id)} onAdvance={() => advance(o)} />
                ))}
                {list.length === 0 && <p className="px-1 py-6 text-center text-sm text-ink-3">Nada aqui.</p>}
              </div>
            </section>
          )
        })}
      </div>

      {closed.length > 0 && (
        <section className="mt-8">
          <button onClick={() => setShowClosed(v => !v)} className="font-bold text-brand">
            {showClosed ? 'Esconder' : 'Mostrar'} encerrados hoje ({closed.length})
          </button>
          {showClosed && (
            <ul className="mt-3 divide-y divide-line rounded-2xl bg-surface">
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

      {sel && (
        <OrderDetail order={sel} storeName={storeName} fakePix={fakePix}
          onClose={() => setSelected(null)} onChange={o => { replace(o); setFresh(p => { const n = new Set(p); n.delete(o.id); return n }) }} />
      )}
    </div>
  )
}

function OrderCard({ order: o, isNew, onOpen, onAdvance }: { order: AdminOrder; isNew: boolean; onOpen: () => void; onAdvance: () => void }) {
  const since = minutesSince(o.received_at ?? o.created_at)
  // tom do cartão envelhece: dentro do prazo → normal; passou de 75% → atenção; passou do prazo → atrasado
  const late = since > o.estimated_minutes
  const warn = !late && since > o.estimated_minutes * 0.75
  const next = nextAction(o)
  const count = o.items.reduce((s, i) => s + i.quantity, 0)

  return (
    <article className={`rounded-xl border-l-4 bg-surface p-3 shadow-sm ${isNew ? 'card-new' : ''} ${
      late ? 'border-danger' : warn ? 'border-accent' : 'border-brand'}`}>
      <button onClick={onOpen} className="block w-full text-left">
        <div className="flex items-baseline justify-between gap-2">
          <span className="tabular font-display text-2xl font-extrabold">#{o.code}</span>
          <span className={`tabular text-sm font-bold ${late ? 'text-danger' : 'text-ink-2'}`}>{since} min</span>
        </div>
        <p className="truncate font-bold">{o.customer_name}</p>
        <p className="text-sm text-ink-2">
          {o.fulfillment === 'delivery' ? `Entrega, ${o.zone_name}` : 'Retirada'}
        </p>
        <p className="mt-1 text-sm">
          {count} {count === 1 ? 'item' : 'itens'}, <span className="tabular font-bold">{money(o.total)}</span>
          {o.payment_status === 'paid' ? <span className="ml-1 text-ok">pago</span> : <span className="ml-1 text-ink-2">cobrar</span>}
        </p>
        {o.notes && <p className="mt-1 truncate text-sm italic text-ink-2">“{o.notes}”</p>}
      </button>
      {next && <Button variant={o.status === 'received' ? 'primary' : 'brand'} className="mt-3 w-full" onClick={onAdvance}>{next.label}</Button>}
    </article>
  )
}
