// Detalhe de um pedido no painel, com o botão do próximo passo.
import { useState } from 'react'
import { Button, ErrorNote, Sheet, Textarea } from '../components/ui'
import { api } from '../lib/api'
import { money, paymentLabel, phone, staffStatusOne, time } from '../lib/format'
import type { AdminOrder, OrderStatus } from '../lib/types'
import { printTicket } from './printTicket'

export function nextAction(o: AdminOrder): { to: OrderStatus; label: string } | null {
  switch (o.status) {
    case 'received': return { to: 'accepted', label: 'Aceitar pedido' }
    case 'accepted': return { to: 'preparing', label: 'Começar preparo' }
    case 'preparing': return { to: 'ready', label: 'Marcar como pronto' }
    case 'ready': return o.fulfillment === 'delivery'
      ? { to: 'out_for_delivery', label: 'Saiu para entrega' }
      : { to: 'completed', label: 'Cliente retirou' }
    case 'out_for_delivery': return { to: 'completed', label: 'Entregue' }
    default: return null
  }
}

export default function OrderDetail({ order: o, storeName, fakePix, onClose, onChange }:
  { order: AdminOrder; storeName: string; fakePix: boolean; onClose: () => void; onChange: (o: AdminOrder) => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cancelling, setCancelling] = useState(false)
  const [reason, setReason] = useState('')

  const run = async (path: string, json: unknown) => {
    setBusy(true); setError(null)
    try { onChange(await api<AdminOrder>(`/api/admin/orders/${o.id}/${path}`, { method: 'POST', json })); return true }
    catch (e) { setError((e as Error).message); return false }
    finally { setBusy(false) }
  }

  const print = () => setError(printTicket(o, storeName) ? null
    : 'O navegador bloqueou a janela de impressão. Permita pop-ups para este site.')

  const next = nextAction(o)
  const finished = o.status === 'completed' || o.status === 'cancelled'
  const wa = `https://wa.me/55${o.customer_phone}?text=${encodeURIComponent(`Olá, ${o.customer_name.split(' ')[0]}! Sobre seu pedido #${o.code}: `)}`

  return (
    <Sheet open onClose={onClose} title={`Pedido #${o.code}`} wide
      footer={
        <div className="flex flex-wrap gap-2">
          {next && <Button variant="primary" busy={busy} onClick={() => run('status', { status: next.to, version: o.version })}>{next.label}</Button>}
          <Button onClick={print}>Imprimir comanda</Button>
          {!finished && o.payment_method !== 'pix_online' && o.payment_status !== 'paid' && (
            <Button busy={busy} onClick={() => run('mark-paid', { version: o.version })}>Marcar como pago</Button>
          )}
          {fakePix && o.status === 'awaiting_payment' && (
            <Button busy={busy} onClick={() => run('simulate-pix', {})}>Simular Pix pago (teste)</Button>
          )}
          {!finished && !cancelling && <Button variant="danger" className="ml-auto" onClick={() => setCancelling(true)}>Cancelar pedido</Button>}
        </div>
      }>
      <div className="grid gap-6 md:grid-cols-[1fr_16rem]">
        <div>
          <p className="text-sm text-ink-2">
            {staffStatusOne[o.status]}. Feito às {time(o.created_at)}, previsão de {o.estimated_minutes} min.
          </p>
          {o.status === 'cancelled' && o.cancel_reason && <p className="mt-2 text-danger">Cancelado: {o.cancel_reason}</p>}
          {o.status === 'cancelled' && o.payment_status === 'paid' && (
            <ErrorNote>{o.payment_method === 'pix_online'
              ? 'Este pedido foi pago por Pix e cancelado. Faça o estorno pelo app do banco ou do Mercado Pago.'
              : 'Este pedido estava pago e foi cancelado. Devolva o valor ao cliente.'}</ErrorNote>
          )}

          <ul className="mt-4 divide-y divide-line">
            {o.items.map((i, idx) => (
              <li key={idx} className="flex gap-3 py-3">
                <span className="tabular w-8 text-lg font-bold text-brand">{i.quantity}×</span>
                <span className="flex-1">
                  <span className="font-bold">{i.name}</span>
                  {/* só o nome da opção, como na comanda: "Combo com batata e refri" já diz tudo */}
                  {i.options.length > 0 && <span className="block text-sm text-ink-2">{i.options.map(op => op.name).join(', ')}</span>}
                  {i.notes && <span className="mt-1 block rounded-md bg-accent/25 px-2 py-0.5 text-sm">{i.notes}</span>}
                </span>
                <span className="tabular">{money(i.line_total)}</span>
              </li>
            ))}
          </ul>
          {o.notes && <p className="mt-2 rounded-xl bg-accent/20 p-3"><b>Observação:</b> {o.notes}</p>}

          <dl className="tabular mt-4 grid grid-cols-[1fr_auto] gap-y-1 border-t border-line pt-3">
            <dt className="text-ink-2">Itens</dt><dd>{money(o.subtotal)}</dd>
            {o.fulfillment === 'delivery' && (<><dt className="text-ink-2">Entrega</dt><dd>{money(o.delivery_fee)}</dd></>)}
            {Number(o.discount) > 0 && (<><dt className="text-ink-2">Desconto{o.coupon_code ? ` (${o.coupon_code})` : ''}</dt><dd className="text-ok">−{money(o.discount)}</dd></>)}
            <dt className="text-lg font-bold">Total</dt><dd className="text-lg font-bold">{money(o.total)}</dd>
          </dl>
        </div>

        <aside className="grid content-start gap-4 text-[15px]">
          <div>
            <h3 className="font-bold">Cliente</h3>
            <p>{o.customer_name}</p>
            <a href={wa} target="_blank" rel="noreferrer" className="text-brand underline">{phone(o.customer_phone)}</a>
            {(o.customer_orders_count ?? 0) > 1 && (
              <p className="text-sm text-ink-2">{o.customer_orders_count}º pedido deste cliente</p>
            )}
          </div>
          <div>
            <h3 className="font-bold">{o.fulfillment === 'delivery' ? 'Entrega' : 'Retirada no local'}</h3>
            {o.fulfillment === 'delivery' && (
              <>
                <p>{o.address_street}, {o.address_number}</p>
                {o.address_complement && <p>{o.address_complement}</p>}
                <p>{o.zone_name}</p>
                {o.address_reference && <p className="text-sm text-ink-2">Ref.: {o.address_reference}</p>}
                <a className="text-sm text-brand underline" target="_blank" rel="noreferrer"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${o.address_street}, ${o.address_number}, ${o.zone_name}`)}`}>
                  Abrir no mapa
                </a>
              </>
            )}
          </div>
          <div>
            <h3 className="font-bold">Pagamento</h3>
            <p>{paymentLabel[o.payment_method]}</p>
            <p className={o.payment_status === 'paid' ? 'text-ok' : 'text-ink-2'}>
              {o.payment_status === 'paid' ? 'Pago' : o.payment_status === 'refunded' ? 'Estornado' : 'A receber'}
            </p>
            {o.change_for && (
              <p className="mt-1 rounded-lg bg-surface-2 p-2 text-sm">
                Levar troco para {money(o.change_for)}: <b>{money(Number(o.change_for) - Number(o.total))}</b>
              </p>
            )}
          </div>
        </aside>
      </div>

      {cancelling && (
        <div className="mt-6 rounded-2xl border border-danger/40 p-4">
          <label className="block font-bold" htmlFor="reason">Motivo do cancelamento (o cliente vê)</label>
          <Textarea id="reason" rows={2} maxLength={300} value={reason} onChange={e => setReason(e.target.value)} className="mt-2"
            placeholder="Ex.: acabou o ingrediente, endereço fora da área" />
          <div className="mt-3 flex gap-2">
            <Button variant="danger" busy={busy} disabled={reason.trim().length < 3}
              onClick={async () => { if (await run('cancel', { version: o.version, reason: reason.trim() })) setCancelling(false) }}>
              Confirmar cancelamento
            </Button>
            <Button variant="quiet" onClick={() => setCancelling(false)}>Voltar</Button>
          </div>
        </div>
      )}
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
    </Sheet>
  )
}
