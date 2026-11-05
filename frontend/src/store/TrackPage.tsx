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

  return (
    <div className="min-h-dvh">
      <header className={`${cancelled ? 'bg-danger' : 'bg-brand'} text-white`}>
        <div className="mx-auto max-w-xl px-5 pt-6 pb-8">
          <Link to="/" className="text-sm text-white/75 underline">Voltar ao cardápio</Link>
          <p className="mt-6 text-white/75">Pedido</p>
          <p className="tabular font-display text-[4.5rem] leading-none font-extrabold">#{order.code}</p>
          <p className="mt-4 text-2xl font-bold" aria-live="polite">{stepLabel(order.status, pickup)}</p>
          {!done && !cancelled && order.status !== 'awaiting_payment' && (
            <p className="mt-1 text-white/80">Previsão: até {time(eta.toISOString())}</p>
          )}
          {cancelled && order.cancel_reason && <p className="mt-1 text-white/90">{order.cancel_reason}</p>}
        </div>
      </header>

      <main className="mx-auto max-w-xl px-5 pb-16">
        {order.status === 'awaiting_payment' && order.pix && <PixBox pix={order.pix} />}

        {!cancelled && order.status !== 'awaiting_payment' && (
          <ol className="mt-8" aria-label="Andamento do pedido">
            {steps.map((s, i) => {
              const at = reached.get(s) ?? (s === 'ready' ? reached.get('out_for_delivery') : undefined)
              const isDone = RANK[s] <= rank
              const current = isDone && (i === steps.length - 1 || RANK[steps[i + 1]] > rank)
              return (
                <li key={s} className="relative flex gap-4 pb-6 last:pb-0">
                  {i < steps.length - 1 && (
                    <span className={`absolute top-7 left-[13px] h-[calc(100%-1.5rem)] w-0.5 ${RANK[steps[i + 1]] <= rank ? 'bg-brand' : 'bg-line'}`} aria-hidden />
                  )}
                  <span className={`relative z-10 grid size-7 shrink-0 place-items-center rounded-full border-2 text-sm ${
                    isDone ? 'border-brand bg-brand text-white' : 'border-line bg-surface'} ${current && !done ? 'ring-4 ring-accent/60' : ''}`}>
                    {isDone ? '✓' : ''}
                  </span>
                  <span className="flex flex-1 items-baseline justify-between gap-3 pt-0.5">
                    <span className={isDone ? 'font-bold' : 'text-ink-3'}>{stepLabel(s, pickup)}</span>
                    {at && <span className="tabular text-sm text-ink-2">{time(at)}</span>}
                  </span>
                </li>
              )
            })}
          </ol>
        )}

        <section className="mt-10">
          <h2 className="text-lg font-bold">Resumo</h2>
          <ul className="mt-3 divide-y divide-line">
            {order.items.map((i, idx) => (
              <li key={idx} className="flex gap-3 py-3">
                <span className="tabular font-bold text-brand">{i.quantity}×</span>
                <span className="flex-1">
                  {i.name}
                  {i.options.length > 0 && <span className="block text-sm text-ink-2">{i.options.map(o => o.name).join(', ')}</span>}
                  {i.notes && <span className="block text-sm italic text-ink-2">“{i.notes}”</span>}
                </span>
                <span className="tabular">{money(i.line_total)}</span>
              </li>
            ))}
          </ul>
          <dl className="tabular mt-3 grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-3">
            <dt className="text-ink-2">Itens</dt><dd>{money(order.subtotal)}</dd>
            {!pickup && (<><dt className="text-ink-2">Entrega ({order.zone_name})</dt><dd>{money(order.delivery_fee)}</dd></>)}
            {Number(order.discount) > 0 && (<><dt className="text-ink-2">Desconto{order.coupon_code ? ` (${order.coupon_code})` : ''}</dt><dd className="text-ok">−{money(order.discount)}</dd></>)}
            <dt className="font-bold">Total</dt><dd className="font-bold">{money(order.total)}</dd>
          </dl>
          <p className="mt-3 text-sm text-ink-2">
            {paymentLabel[order.payment_method]}
            {order.payment_status === 'paid' && ' (pago)'}
            {order.change_for && `, troco para ${money(order.change_for)}`}
          </p>
          {order.address_line && <p className="mt-1 text-sm text-ink-2">Entregar em {order.address_line}, {order.zone_name}</p>}
        </section>

        {order.store_whatsapp && (
          <a href={`https://wa.me/${order.store_whatsapp}?text=${encodeURIComponent(`Olá! Sobre o pedido #${order.code}`)}`}
            target="_blank" rel="noreferrer"
            className="mt-8 flex min-h-12 items-center justify-center rounded-xl border border-line bg-surface font-bold text-brand">
            Falar com a loja no WhatsApp
          </a>
        )}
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
      QRCode.toCanvas(canvas.current, pix.qr_code, { width: 232, margin: 1, color: { dark: '#7E3519', light: '#FFFFFF' } })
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
    <section className="-mt-4 rounded-3xl border border-line bg-surface p-5 text-center shadow-sm">
      <p className="font-bold">Pague {money(pix.amount)} com Pix para a loja começar a preparar</p>
      <div className="mt-4 flex justify-center">
        {pix.qr_code_base64
          ? <img src={`data:image/png;base64,${pix.qr_code_base64}`} alt="QR Code Pix" className="size-58 rounded-xl" />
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
