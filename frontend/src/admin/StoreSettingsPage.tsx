// Configurações da loja.
import { useEffect, useState, type ReactNode } from 'react'
import { useOutletContext } from 'react-router-dom'
import { Button, ErrorNote, Field, Input, Spinner, Textarea, Toggle } from '../components/ui'
import { api } from '../lib/api'
import { decimal, weekdays } from '../lib/format'
import type { OpeningHours, StoreSettings } from '../lib/types'
import type { StoreContext } from './AdminLayout'

export default function StoreSettingsPage() {
  const { store: menuStore, setStore: setMenuStore } = useOutletContext<StoreContext>()
  const [s, setS] = useState<StoreSettings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)
  // Sem gateway no servidor (PAYMENT_PROVIDER=none) o Pix na hora não tem como funcionar
  const [noGateway, setNoGateway] = useState(false)

  useEffect(() => {
    Promise.all([api<StoreSettings>('/api/admin/store'), api<{ payment_provider: string }>('/api/admin/info')])
      .then(([st, info]) => {
        const none = info.payment_provider === 'none'
        setNoGateway(none)
        setS(none ? { ...st, accepts_pix_online: false } : st)
      })
      .catch(e => setError(e.message))
  }, [])
  // Abrir ou fechar pelo menu vale aqui também; senão, salvar desfaria o que foi feito lá.
  const menuOpen = menuStore?.is_open
  useEffect(() => { if (menuOpen !== undefined) setS(prev => prev && { ...prev, is_open: menuOpen }) }, [menuOpen])
  if (!s) return error ? <div className="p-5"><ErrorNote>{error}</ErrorNote></div> : <Spinner />

  const set = <K extends keyof StoreSettings>(k: K, v: StoreSettings[K]) => { setS({ ...s, [k]: v }); setSaved(false) }

  const save = async () => {
    setBusy(true); setError(null)
    try {
      const next = await api<StoreSettings>('/api/admin/store', {
        method: 'PUT', json: { ...s, min_order_value: decimal(s.min_order_value) || '0' },
      })
      setS(next); setMenuStore(next)
      setSaved(true)
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  const anyPayment = s.accepts_cash || s.accepts_card_on_delivery || s.accepts_pix_on_delivery || s.accepts_pix_online

  return (
    <div className="mx-auto max-w-3xl px-5 py-6 lg:px-8 pb-28">
      <h1 className="text-[1.9rem] uppercase">Configurações da loja</h1>

      <Block title="Identidade">
        <Field label="Nome da loja"><Input value={s.name} onChange={e => set('name', e.target.value)} /></Field>
        <Field label="Frase de apresentação"><Input value={s.tagline ?? ''} onChange={e => set('tagline', e.target.value || null)} placeholder="Ex.: Smash burger na chapa desde 2015" /></Field>
        <Field label="Link do logo (opcional)"><Input value={s.logo_url ?? ''} onChange={e => set('logo_url', e.target.value || null)} /></Field>
        <Field label="Endereço da loja" hint="Aparece para quem escolhe retirar no local.">
          <Input value={s.address ?? ''} onChange={e => set('address', e.target.value || null)} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefone"><Input value={s.phone ?? ''} onChange={e => set('phone', e.target.value || null)} /></Field>
          <Field label="WhatsApp" hint="Com 55 e DDD, ex.: 5584999998888">
            <Input inputMode="numeric" value={s.whatsapp ?? ''} onChange={e => set('whatsapp', e.target.value || null)} />
          </Field>
        </div>
      </Block>

      <Block title="Funcionamento">
        <Toggle checked={s.is_open} onChange={v => set('is_open', v)} label="Loja aberta (interruptor manual)" />
        <HoursEditor value={s.opening_hours} onChange={v => set('opening_hours', v)} />
        <Field label="Mensagem quando estiver fechada">
          <Textarea rows={2} value={s.closed_message ?? ''} onChange={e => set('closed_message', e.target.value || null)} placeholder="Ex.: Abrimos de terça a domingo, das 18h às 23h" />
        </Field>
      </Block>

      <Block title="Pedidos">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Pedido mínimo (R$)" hint="0 = sem mínimo. Conta só os itens, sem a entrega.">
            <Input inputMode="decimal" value={s.min_order_value} onChange={e => set('min_order_value', e.target.value)} />
          </Field>
          <Field label="Tempo de preparo (min)">
            <Input type="number" min={5} max={240} value={s.prep_time_minutes} onChange={e => set('prep_time_minutes', Number(e.target.value))} />
          </Field>
        </div>
        <Toggle checked={s.accepts_delivery} onChange={v => set('accepts_delivery', v)} label="Fazer entregas" />
        <Toggle checked={s.accepts_pickup} onChange={v => set('accepts_pickup', v)} label="Aceitar retirada no local" />
      </Block>

      <Block title="Formas de pagamento">
        <div>
          <Toggle checked={s.accepts_pix_online} onChange={v => set('accepts_pix_online', v)} disabled={noGateway}
            label="Pix na hora do pedido (QR Code, confirmação automática)" />
          {noGateway && <p className="ml-14 text-sm text-ink-2">Disponível depois que a loja tiver conta no Mercado Pago. Por enquanto, use Pix na entrega.</p>}
        </div>
        <Toggle checked={s.accepts_pix_on_delivery} onChange={v => set('accepts_pix_on_delivery', v)} label="Pix na entrega" />
        <Toggle checked={s.accepts_card_on_delivery} onChange={v => set('accepts_card_on_delivery', v)} label="Cartão na entrega (maquininha)" />
        <Toggle checked={s.accepts_cash} onChange={v => set('accepts_cash', v)} label="Dinheiro" />
        {!anyPayment && <p className="text-sm text-danger">Ative ao menos uma forma, senão ninguém consegue finalizar o pedido.</p>}
      </Block>

      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 px-4 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-4">
          <Button variant="brand" busy={busy} onClick={save}>Salvar configurações</Button>
          {saved && <span className="text-ok">Configurações salvas.</span>}
          {error && <ErrorNote>{error}</ErrorNote>}
        </div>
      </div>
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-2xl bg-surface p-5">
      <h2 className="mb-4 text-xl font-bold">{title}</h2>
      <div className="grid gap-4">{children}</div>
    </section>
  )
}

function HoursEditor({ value, onChange }: { value: OpeningHours; onChange: (v: OpeningHours) => void }) {
  const unrestricted = Object.keys(value).length === 0
  const setDay = (d: number, ranges: [string, string][]) => {
    const next = { ...value }
    if (ranges.length) next[String(d)] = ranges
    else delete next[String(d)]
    // marca dias fechados com [] para não cair no "sem restrição"
    onChange(Object.keys(next).length ? next : { [String(d)]: [] })
  }

  return (
    <div>
      <Toggle checked={!unrestricted} label="Abrir e fechar sozinha nos horários abaixo"
        onChange={v => onChange(v ? Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(d => [String(d), [['18:00', '23:00']]])) : {})} />
      {unrestricted
        ? <p className="mt-1 text-sm text-ink-2">Sem horário: vale só o interruptor manual.</p>
        : (
          <div className="mt-3 divide-y divide-line rounded-xl border border-line">
            {weekdays.map((name, d) => {
              const ranges = (value[String(d)] ?? []) as [string, string][]
              return (
                <div key={d} className="flex flex-wrap items-center gap-3 px-3 py-2">
                  <span className="w-20 font-bold">{name}</span>
                  {ranges.length === 0 && <span className="text-sm text-ink-3">Fechado</span>}
                  {ranges.map((r, i) => (
                    <span key={i} className="flex items-center gap-1">
                      <Input type="time" aria-label={`${name} abre`} className="w-28" value={r[0]}
                        onChange={e => setDay(d, ranges.map((x, k) => (k === i ? [e.target.value, x[1]] : x)))} />
                      <span>às</span>
                      <Input type="time" aria-label={`${name} fecha`} className="w-28" value={r[1]}
                        onChange={e => setDay(d, ranges.map((x, k) => (k === i ? [x[0], e.target.value] : x)))} />
                      <button className="px-2 text-xl text-ink-2" aria-label="Remover turno" onClick={() => setDay(d, ranges.filter((_, k) => k !== i))}>×</button>
                    </span>
                  ))}
                  <button className="text-sm font-bold text-brand" onClick={() => setDay(d, [...ranges, ['18:00', '23:00']])}>
                    {ranges.length ? 'Mais um turno' : 'Abrir neste dia'}
                  </button>
                </div>
              )
            })}
          </div>
        )}
      {!unrestricted && <p className="mt-1 text-xs text-ink-3">Turno que passa da meia-noite (ex.: 18:00 às 02:00) funciona normalmente.</p>}
    </div>
  )
}
