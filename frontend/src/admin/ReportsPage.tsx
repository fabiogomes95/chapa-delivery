// Relatório de vendas do período.
import { useEffect, useState } from 'react'
import { ErrorNote, Field, Input, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { money, paymentLabel } from '../lib/format'
import type { PaymentMethod, Summary } from '../lib/types'

const iso = (d: Date) => d.toLocaleDateString('sv-SE') // YYYY-MM-DD no fuso local

export default function ReportsPage() {
  const today = new Date()
  const [from, setFrom] = useState(iso(new Date(today.getFullYear(), today.getMonth(), 1)))
  const [to, setTo] = useState(iso(today))
  const [data, setData] = useState<Summary | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setData(null); setError(null)
    api<Summary>(`/api/admin/reports/summary?date_from=${from}&date_to=${to}`).then(d => { if (alive) setData(d) }).catch(e => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [from, to])

  const maxDay = Math.max(1, ...(data?.by_day.map(d => Number(d.total)) ?? [1]))

  return (
    <div className="mx-auto max-w-4xl px-5 py-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-[1.9rem] uppercase">Relatórios</h1>
        <div className="flex gap-3">
          <Field label="De"><Input type="date" value={from} onChange={e => setFrom(e.target.value)} /></Field>
          <Field label="Até"><Input type="date" value={to} onChange={e => setTo(e.target.value)} /></Field>
        </div>
      </div>
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
      {!data ? !error && <Spinner /> : (
        <>
          <p className="mt-6 text-lg">
            <b className="tabular font-display text-4xl text-brand">{money(data.revenue)}</b>
            <span className="ml-2 text-ink-2">
              em {data.completed_orders} {data.completed_orders === 1 ? 'pedido concluído' : 'pedidos concluídos'}
            </span>
          </p>
          <dl className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
            <Row k="Ticket médio" v={money(data.average_ticket)} />
            <Row k="Taxas de entrega recebidas" v={money(data.delivery_fees)} />
            <Row k="Descontos em cupons" v={money(data.discounts)} />
            <Row k="Tempo médio até concluir" v={data.avg_minutes_to_complete != null ? `${data.avg_minutes_to_complete} min` : '—'} />
            <Row k="Cancelados" v={`${data.cancelled_orders} (${money(data.cancelled_value)})`} />
          </dl>

          {data.by_day.length > 1 && (
            <section className="mt-8">
              <h2 className="text-xl font-bold">Por dia</h2>
              <ul className="mt-3 grid gap-1.5">
                {data.by_day.map(d => (
                  <li key={d.key} className="grid grid-cols-[5.5rem_1fr_6.5rem] items-center gap-3 text-sm">
                    <span className="tabular text-ink-2">{d.key.slice(8, 10)}/{d.key.slice(5, 7)}</span>
                    <span className="h-5 rounded bg-brand" style={{ width: `${(Number(d.total) / maxDay) * 100}%` }} aria-hidden />
                    <span className="tabular text-right">{money(d.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="mt-8 grid gap-8 md:grid-cols-2">
            <section>
              <h2 className="text-xl font-bold">Mais vendidos</h2>
              <ol className="mt-3 divide-y divide-line rounded-2xl bg-surface">
                {data.top_items.map(t => (
                  <li key={t.name} className="flex gap-3 px-4 py-2.5">
                    <span className="tabular w-10 font-bold text-brand">{t.quantity}×</span>
                    <span className="flex-1">{t.name}</span>
                    <span className="tabular text-ink-2">{money(t.total)}</span>
                  </li>
                ))}
                {!data.top_items.length && <li className="px-4 py-4 text-ink-3">Sem vendas no período.</li>}
              </ol>
            </section>
            <section>
              <h2 className="text-xl font-bold">Por forma de pagamento</h2>
              <ul className="mt-3 divide-y divide-line rounded-2xl bg-surface">
                {data.by_payment.map(b => (
                  <li key={b.key} className="flex gap-3 px-4 py-2.5">
                    <span className="flex-1">{paymentLabel[b.key as PaymentMethod] ?? b.key}</span>
                    <span className="tabular text-ink-2">{b.orders}</span>
                    <span className="tabular w-28 text-right">{money(b.total)}</span>
                  </li>
                ))}
              </ul>
              <h2 className="mt-6 text-xl font-bold">Entrega × retirada</h2>
              <ul className="mt-3 divide-y divide-line rounded-2xl bg-surface">
                {data.by_fulfillment.map(b => (
                  <li key={b.key} className="flex gap-3 px-4 py-2.5">
                    <span className="flex-1">{b.key === 'delivery' ? 'Entrega' : 'Retirada'}</span>
                    <span className="tabular text-ink-2">{b.orders}</span>
                    <span className="tabular w-28 text-right">{money(b.total)}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  )
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between gap-4 border-b border-line py-1.5"><dt className="text-ink-2">{k}</dt><dd className="tabular font-bold">{v}</dd></div>
)
