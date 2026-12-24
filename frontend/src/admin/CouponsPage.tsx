// Cupons de desconto: criar, editar e desativar.
import { useCallback, useEffect, useState } from 'react'
import { useConfirm } from '../components/ConfirmDialog'
import { Button, ErrorNote, Field, Input, Select, Sheet, Spinner, Toggle } from '../components/ui'
import { api } from '../lib/api'
import { money } from '../lib/format'
import type { Coupon, CouponKind } from '../lib/types'

// Campos como texto enquanto o dono digita; viram número/null só ao salvar.
interface Draft {
  id?: string; version?: number
  code: string; kind: CouponKind; value: string; min_order_value: string
  max_uses: string; max_uses_per_customer: string
  valid_from: string; valid_until: string; is_active: boolean
}

const blank: Draft = {
  code: '', kind: 'percent', value: '', min_order_value: '', max_uses: '', max_uses_per_customer: '',
  valid_from: '', valid_until: '', is_active: true,
}

const toDraft = (c: Coupon): Draft => ({
  id: c.id, version: c.version, code: c.code, kind: c.kind,
  value: c.value.replace('.', ','), min_order_value: Number(c.min_order_value) > 0 ? c.min_order_value.replace('.', ',') : '',
  max_uses: c.max_uses?.toString() ?? '', max_uses_per_customer: c.max_uses_per_customer?.toString() ?? '',
  valid_from: c.valid_from ?? '', valid_until: c.valid_until ?? '', is_active: c.is_active,
})

const toBody = (d: Draft) => ({
  code: d.code,
  kind: d.kind,
  value: d.value.replace(',', '.'),
  min_order_value: d.min_order_value ? d.min_order_value.replace(',', '.') : '0',
  max_uses: d.max_uses ? Number(d.max_uses) : null,
  max_uses_per_customer: d.max_uses_per_customer ? Number(d.max_uses_per_customer) : null,
  valid_from: d.valid_from || null,
  valid_until: d.valid_until || null,
  is_active: d.is_active,
  ...(d.id ? { version: d.version } : {}),
})

const brDate = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`

const discountLabel = (c: Coupon) =>
  c.kind === 'percent' ? `${Number(c.value).toLocaleString('pt-BR')}% nos itens` : `${money(c.value)} nos itens`

function rules(c: Coupon): string[] {
  const r: string[] = []
  if (Number(c.min_order_value) > 0) r.push(`Pedido a partir de ${money(c.min_order_value)}`)
  if (c.valid_from && c.valid_until) r.push(`De ${brDate(c.valid_from)} a ${brDate(c.valid_until)}`)
  else if (c.valid_from) r.push(`A partir de ${brDate(c.valid_from)}`)
  else if (c.valid_until) r.push(`Até ${brDate(c.valid_until)}`)
  if (c.max_uses_per_customer) r.push(`${c.max_uses_per_customer}× por cliente`)
  return r
}

export default function CouponsPage() {
  const confirm = useConfirm()
  const [coupons, setCoupons] = useState<Coupon[] | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(() => api<Coupon[]>('/api/admin/coupons').then(setCoupons).catch(e => setError(e.message)), [])
  useEffect(() => { load() }, [load])

  const togglePause = async (c: Coupon) => {
    setError(null)
    try {
      await api(`/api/admin/coupons/${c.id}`, { method: 'PUT', json: toBody({ ...toDraft(c), is_active: !c.is_active }) })
    } catch (e) { setError((e as Error).message) }
    load()
  }
  const remove = async (c: Coupon) => {
    if (!await confirm({ title: `Apagar o cupom ${c.code}?`, message: 'Pedidos antigos continuam mostrando o desconto.', action: 'Apagar cupom' })) return
    setError(null)
    try { await api(`/api/admin/coupons/${c.id}`, { method: 'DELETE' }) } catch (e) { setError((e as Error).message) }
    load()
  }

  if (!coupons) return error ? <div className="p-4"><ErrorNote>{error}</ErrorNote></div> : <Spinner />

  return (
    <div className="mx-auto max-w-3xl px-5 py-6 lg:px-8">
      <h1 className="text-[1.9rem] uppercase">Cupons de desconto</h1>
      <p className="mt-1 text-ink-2">O cliente digita o código na sacola. O desconto vale só para os itens; a taxa de entrega é cobrada inteira.</p>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <ul className="mt-6 grid gap-3">
        {coupons.map(c => (
          <li key={c.id} className={`rounded-2xl bg-surface p-4 ${c.is_active ? '' : 'text-ink-3'}`}>
            <div className="flex flex-wrap items-start gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1">
                <p className="text-xl font-bold tracking-wide">{c.code}</p>
                <p className={c.is_active ? 'text-brand font-bold' : ''}>{discountLabel(c)}</p>
                {rules(c).length > 0 && <p className="mt-1 text-sm text-ink-2">{rules(c).join(' · ')}</p>}
              </div>
              <p className="tabular text-right text-sm text-ink-2">
                <span className="block text-lg font-bold text-ink">{c.max_uses ? `${c.uses} de ${c.max_uses}` : c.uses}</span>
                {c.uses === 1 ? 'uso' : 'usos'}
              </p>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2">
              <Toggle checked={c.is_active} onChange={() => togglePause(c)} label={c.is_active ? 'Valendo' : 'Pausado'} />
              <span className="flex-1" />
              <Button variant="quiet" className="min-h-9" onClick={() => setDraft(toDraft(c))}>Editar</Button>
              <Button variant="quiet" className="min-h-9 text-danger" onClick={() => remove(c)}>Apagar</Button>
            </div>
          </li>
        ))}
      </ul>
      {coupons.length === 0 && <p className="mt-2 rounded-2xl bg-surface px-4 py-6 text-ink-2">Nenhum cupom ainda.</p>}

      <Button variant="brand" className="mt-4" onClick={() => setDraft(blank)}>Criar cupom</Button>

      {draft && <CouponSheet initial={draft} onClose={() => setDraft(null)} onSaved={() => { setDraft(null); load() }} />}
    </div>
  )
}

function CouponSheet({ initial, onClose, onSaved }: { initial: Draft; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (patch: Partial<Draft>) => setD(prev => ({ ...prev, ...patch }))
  const onlyDigits = (v: string) => v.replace(/\D/g, '')
  const decimal = (v: string) => v.replace(/[^\d,.]/g, '')

  const save = async () => {
    setBusy(true); setError(null)
    try {
      await api(d.id ? `/api/admin/coupons/${d.id}` : '/api/admin/coupons', { method: d.id ? 'PUT' : 'POST', json: toBody(d) })
      onSaved()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Sheet open onClose={onClose} title={d.id ? `Editar ${initial.code}` : 'Novo cupom'}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>Cancelar</Button>
          <Button variant="brand" busy={busy} disabled={!d.code.trim() || !d.value} onClick={save}>
            {d.id ? 'Salvar cupom' : 'Criar cupom'}
          </Button>
        </div>
      }>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Código" hint="Letras sem acento, números, - ou _" className="col-span-2">
          <Input autoFocus value={d.code} maxLength={30} autoCapitalize="characters" spellCheck={false}
            onChange={e => set({ code: e.target.value.toUpperCase().replace(/\s/g, '') })} placeholder="Ex.: BPM10" />
        </Field>
        <Field label="Tipo de desconto">
          <Select value={d.kind} onChange={e => set({ kind: e.target.value as CouponKind })}>
            <option value="percent">Percentual (%)</option>
            <option value="fixed">Valor fixo (R$)</option>
          </Select>
        </Field>
        <Field label={d.kind === 'percent' ? 'Percentual' : 'Valor (R$)'}>
          <Input inputMode="decimal" value={d.value} onChange={e => set({ value: decimal(e.target.value) })}
            placeholder={d.kind === 'percent' ? 'Ex.: 10' : 'Ex.: 5,00'} />
        </Field>
        <Field label="Pedido mínimo em itens (R$)" hint="Vazio = qualquer valor" className="col-span-2">
          <Input inputMode="decimal" value={d.min_order_value} onChange={e => set({ min_order_value: decimal(e.target.value) })} />
        </Field>
        <Field label="Vale de" hint="Vazio = desde já">
          <Input type="date" value={d.valid_from} onChange={e => set({ valid_from: e.target.value })} />
        </Field>
        <Field label="Vale até" hint="Inclui o dia todo">
          <Input type="date" value={d.valid_until} onChange={e => set({ valid_until: e.target.value })} />
        </Field>
        <Field label="Usos no total" hint="Vazio = sem limite">
          <Input inputMode="numeric" value={d.max_uses} onChange={e => set({ max_uses: onlyDigits(e.target.value) })} />
        </Field>
        <Field label="Usos por cliente" hint="Conta pelo celular. 1 = primeira compra">
          <Input inputMode="numeric" value={d.max_uses_per_customer} onChange={e => set({ max_uses_per_customer: onlyDigits(e.target.value) })} />
        </Field>
        <div className="col-span-2">
          <Toggle checked={d.is_active} onChange={v => set({ is_active: v })} label={d.is_active ? 'Valendo' : 'Pausado'} />
        </div>
      </div>
      {error && <div className="mt-3"><ErrorNote>{error}</ErrorNote></div>}
    </Sheet>
  )
}
