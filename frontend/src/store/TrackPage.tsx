// Acompanhamento do pedido pelo cliente.
import QRCode from 'qrcode'
import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Button, ErrorNote, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { customerStatus, money, paymentLabel, time } from '../lib/format'
import type { OrderStatus, PublicOrder } from '../lib/types'
import { forgetOrder } from './recent'

const DELIVERY_STEPS: OrderStatus[] = ['received', 'accepted', 'preparing', 'out_for_delivery', 'completed']
const PICKUP_STEPS: OrderStatus[] = ['received', 'accepted', 'preparing', 'ready', 'completed']
const RANK: Record<OrderStatus, number> = {
  awaiting_payment: -1, received: 0, accepted: 1, preparing: 2, ready: 3, out_for_delivery: 3.5, completed: 4, cancelled: -2,
}

function stepLabel(s: OrderStatus, pickup: boolean) {
  if (pickup && s === 'ready') return 'Pronto para retirar'
  if (pickup && s === 'completed') return 'Retirado'
  return customerStatus[s]
}

export default function TrackPage() {
  const { token = '' } = useParams()
  const [order, setOrder] = useState<PublicOrder | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const load = async () => {
      try {
        const o = await api<PublicOrder>(`/api/public/orders/${encodeURIComponent(token)}`)
        if (!alive) return
        setOrder(o); setError(null)
        if (o.status === 'completed' || o.status === 'cancelled') { forgetOrder(); return }
        // Pix pendente: consulta mais rápido para a confirmação aparecer logo
        timer = setTimeout(load, o.status === 'awaiting_payment' ? 5000 : 15000)
      } catch (e) {
        if (!alive) return
        setError((e as Error).message)
        timer = setTimeout(load, 20000)
      }
    }
    load()
    return () => { alive = false; clearTimeout(timer) }
  }, [token])

  if (!order) return error ? <div className="mx-auto max-w-xl p-5"><ErrorNote>{error}</ErrorNote></div> : <Spinner label="Buscando seu pedido" />

  const pickup = order.fulfillment === 'pickup'
  const steps = pickup ? PICKUP_STEPS : DELIVERY_STEPS
  const reached = new Map(order.timeline.map(t => [t.status, t.at]))
  const rank = RANK[order.status]
  const eta = new Date(new Date(order.created_at).getTime() + order.estimated_minutes * 60000)
  const done = order.status === 'completed'
  const cancelled = order.status === 'cancelled'

  const whatsapp = order.store_whatsapp && (
    <a href={`https://wa.me/${order.store_whatsapp}?text=${encodeURIComponent(`Olá! Sobre o pedido #${order.code}`)}`}
      target="_blank" rel="noreferrer"
      className="flex min-h-13 items-center justify-center gap-2.5 rounded-[18px] bg-surface font-bold shadow-card hover:bg-surface-2">
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 0 1-13.5 7.8L3 21l1.2-4.5A9 9 0 1 1 21 12z" /></svg>
      Falar com a loja no WhatsApp
    </a>
  )

  return (
    <div className="min-h-dvh pb-16">
      <header className={`rounded-b-[28px] ${cancelled ? 'bg-danger-soft' : 'bg-surface'}`}>
        <div className="mx-auto max-w-xl px-5 pt-3 pb-7">
          <Link to="/" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold text-ink-2 hover:text-ink">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
            Voltar ao cardápio
          </Link>
          <p className="mt-4 text-ink-2">Pedido</p>
          <h1 className="tabular text-[4rem] leading-none">#{order.code}</h1>
          <p className={`mt-4 text-2xl font-bold ${cancelled ? 'text-danger' : ''}`} aria-live="polite">{stepLabel(order.status, pickup)}</p>
          {!done && !cancelled && order.status !== 'awaiting_payment' && (
            <p className="mt-1 text-ink-2">Previsão: até {time(eta.toISOString())}</p>
          )}
          {cancelled && order.cancel_reason && <p className="mt-1 text-ink">{order.cancel_reason}</p>}

          {!cancelled && order.status !== 'awaiting_payment' && (
            <ol className="mt-6 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${steps.length - 1}, minmax(0, 1fr))` }} aria-label="Andamento do pedido">
              {steps.slice(1).map(s => {
                const at = reached.get(s) ?? (s === 'ready' ? reached.get('out_for_delivery') : undefined)
                const isDone = RANK[s] <= rank
                return (
                  <li key={s} className="flex flex-col gap-2" aria-current={s === order.status ? 'step' : undefined}>
                    <span className={`h-1.5 rounded-full ${isDone ? 'bg-brand' : 'bg-surface-2'}`} />
                    <span className={`text-xs leading-tight font-bold ${isDone ? 'text-ink' : 'text-ink-2'}`}>
                      {stepLabel(s, pickup)}
                      {at && <span className="tabular block font-normal text-ink-2">{time(at)}</span>}
                    </span>
                  </li>
                )
              })}
            </ol>
          )}
        </div>
      </header>

      <main className="mx-auto grid max-w-xl gap-3 px-4 pt-4">
        {order.status === 'awaiting_payment' && order.pix && <PixBox pix={order.pix} />}

        {whatsapp}

        <section className="rounded-3xl bg-surface p-4 shadow-card">
          <h2 className="text-[17px] font-bold">{pickup ? 'Retirada' : 'Entrega'}</h2>
          {order.address_line
            ? <p className="mt-0.5 text-ink-2">{order.address_line} · {order.zone_name}</p>
            : <p className="mt-0.5 text-ink-2">Retire no balcão da loja.</p>}
          <p className="mt-2.5">
            <b>{paymentLabel[order.payment_method]}</b>
            {order.payment_status === 'paid' && <span className="font-bold text-ok"> · pago</span>}
            {order.change_for && <span className="text-ink-2"> · troco para {money(order.change_for)}</span>}
          </p>
        </section>

        <section className="rounded-3xl bg-surface p-4 shadow-card">
          <h2 className="text-[17px] font-bold">Seu pedido</h2>
          <ul className="mt-2 divide-y divide-line">
            {order.items.map((i, idx) => (
              <li key={idx} className="flex gap-3 py-2.5">
                <span className="tabular font-bold text-brand">{i.quantity}×</span>
                <span className="flex-1">
                  {i.name}
                  {i.options.length > 0 && <span className="block text-[13px] text-ink-2">{i.options.map(o => o.name).join(', ')}</span>}
                  {i.notes && <span className="block text-[13px] italic text-ink-2">“{i.notes}”</span>}
                </span>
                <span className="tabular">{money(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <dl className="tabular mt-2 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-line pt-3">
            <dt className="text-ink-2">Itens</dt><dd>{money(order.subtotal)}</dd>
            {!pickup && (<><dt className="text-ink-2">Entrega ({order.zone_name})</dt><dd>{money(order.delivery_fee)}</dd></>)}
            {Number(order.discount) > 0 && (<><dt className="text-ink-2">Desconto{order.coupon_code ? ` (${order.coupon_code})` : ''}</dt><dd className="font-bold text-ok">−{money(order.discount)}</dd></>)}
            <dt className="text-lg font-bold">Total</dt><dd className="text-lg font-bold">{money(order.total)}</dd>
          </dl>
        </section>
      </main>
    </div>
  )
}

function PixBox({ pix }: { pix: NonNullable<PublicOrder['pix']> }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [copied, setCopied] = useState(false)
  const [left, setLeft] = useState(() => new Date(pix.expires_at).getTime() - Date.now())

  useEffect(() => {
    if (!pix.qr_code_base64 && canvas.current) {
      QRCode.toCanvas(canvas.current, pix.qr_code, { width: 232, margin: 1, color: { dark: '#0D0E11', light: '#FFFFFF' } })
    }
  }, [pix])
  useEffect(() => {
    const t = setInterval(() => setLeft(new Date(pix.expires_at).getTime() - Date.now()), 1000)
    return () => clearInterval(t)
  }, [pix.expires_at])

  const copy = async () => {
    try { await navigator.clipboard.writeText(pix.qr_code); setCopied(true); setTimeout(() => setCopied(false), 2500) }
    catch { /* navegador sem clipboard — o código fica visível pra copiar na mão */ }
  }
  const mm = Math.max(0, Math.floor(left / 60000))
  const ss = Math.max(0, Math.floor((left % 60000) / 1000))

  return (
    <section className="rounded-3xl bg-surface p-5 text-center shadow-card">
      <p className="font-bold">Pague {money(pix.amount)} com Pix para a loja começar a preparar</p>
      <div className="mt-4 flex justify-center">
        {pix.qr_code_base64
          ? <img src={`data:image/png;base64,${pix.qr_code_base64}`} alt="QR Code Pix" className="size-58 rounded-xl bg-white p-2" />
          : <canvas ref={canvas} aria-label="QR Code Pix" className="rounded-xl" />}
      </div>
      <p className="mt-3 text-sm text-ink-2">No celular? Copie o código e cole no app do banco, em Pix Copia e Cola.</p>
      <Button variant="primary" className="mt-3 w-full" onClick={copy}>{copied ? 'Código copiado' : 'Copiar código Pix'}</Button>
      <p className="mt-2 break-all rounded-lg bg-surface-2 p-2 text-left text-xs text-ink-3 select-all">{pix.qr_code}</p>
      <p className="tabular mt-3 text-sm text-ink-2" aria-live="off">
        {left > 0 ? `Expira em ${mm}:${String(ss).padStart(2, '0')}. A confirmação aparece aqui sozinha.` : 'Este Pix expirou.'}
      </p>
    </section>
  )
}
