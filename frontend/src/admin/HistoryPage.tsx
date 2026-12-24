// Histórico de pedidos, com busca e período.
import { useEffect, useState } from 'react'
import { Button, ErrorNote, Field, Input, Spinner } from '../components/ui'
import { api } from '../lib/api'
import { money, paymentLabel, staffStatusOne, time } from '../lib/format'
import type { AdminOrder, StoreSettings } from '../lib/types'
import OrderDetail from './OrderDetail'

const PAGE = 50
const iso = (d: Date) => d.toLocaleDateString('sv-SE')

export default function HistoryPage() {
  const [from, setFrom] = useState(iso(new Date(Date.now() - 6 * 86400000)))
  const [to, setTo] = useState(iso(new Date()))
  const [q, setQ] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [data, setData] = useState<{ items: AdminOrder[]; total: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sel, setSel] = useState<AdminOrder | null>(null)

  const [storeName, setStoreName] = useState('')  // sai no topo da comanda reimpressa

  useEffect(() => { api<StoreSettings>('/api/admin/store').then(s => setStoreName(s.name)).catch(() => {}) }, [])
  useEffect(() => {
    let alive = true
    setData(null); setError(null)
    const p = new URLSearchParams({ date_from: from, date_to: to, limit: String(PAGE), offset: String(page * PAGE) })
    if (query) p.set('q', query)
    api<{ items: AdminOrder[]; total: number }>(`/api/admin/orders?${p}`).then(d => { if (alive) setData(d) }).catch(e => { if (alive) setError(e.message) })
    return () => { alive = false }
  }, [from, to, query, page])

  return (
    <div className="mx-auto max-w-5xl px-5 py-6 lg:px-8">
      <h1 className="text-[1.9rem] uppercase">Histórico de pedidos</h1>
      <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); setPage(0); setQuery(q.trim()) }}>
        <Field label="De"><Input type="date" value={from} onChange={e => { setPage(0); setFrom(e.target.value) }} /></Field>
        <Field label="Até"><Input type="date" value={to} onChange={e => { setPage(0); setTo(e.target.value) }} /></Field>
        <Field label="Buscar" className="min-w-56 flex-1"><Input value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, telefone ou nº do pedido" /></Field>
        <Button type="submit">Buscar</Button>
      </form>
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
      {!data ? !error && <Spinner /> : (
        <>
          <div className="mt-6 overflow-x-auto rounded-2xl bg-surface">
            <table className="w-full text-left text-[15px]">
              <thead className="border-b border-line text-sm text-ink-2">
                <tr><th className="px-4 py-3">Nº</th><th>Data</th><th>Cliente</th><th>Status</th><th>Pagamento</th><th className="pr-4 text-right">Total</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map(o => (
                  <tr key={o.id} className="cursor-pointer hover:bg-surface-2" onClick={() => setSel(o)}>
                    <td className="tabular px-4 py-2.5 font-bold">#{o.code}</td>
                    <td className="tabular whitespace-nowrap">{new Date(o.created_at).toLocaleDateString('pt-BR')} {time(o.created_at)}</td>
                    <td>{o.customer_name}</td>
                    <td className={o.status === 'cancelled' ? 'text-danger' : ''}>{staffStatusOne[o.status]}</td>
                    <td className="text-ink-2">{paymentLabel[o.payment_method]}</td>
                    <td className="tabular pr-4 text-right">{money(o.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.items.length && <p className="px-4 py-6 text-ink-2">Nenhum pedido neste período.</p>}
          </div>
          {data.total > PAGE && (
            <div className="mt-4 flex items-center gap-3">
              <Button disabled={page === 0} onClick={() => setPage(p => p - 1)}>Anteriores</Button>
              <span className="tabular text-sm text-ink-2">{page * PAGE + 1}–{Math.min(data.total, (page + 1) * PAGE)} de {data.total}</span>
              <Button disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(p => p + 1)}>Próximos</Button>
            </div>
          )}
        </>
      )}
      {sel && <OrderDetail order={sel} storeName={storeName} fakePix={false} onClose={() => setSel(null)}
        onChange={o => { setSel(o); setData(d => d && { ...d, items: d.items.map(x => (x.id === o.id ? o : x)) }) }} />}
    </div>
  )
}
