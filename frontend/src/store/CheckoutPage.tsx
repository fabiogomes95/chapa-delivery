// Fechamento do pedido: entrega ou retirada, dados do cliente e pagamento.
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Card, ErrorNote, Field, Input, Photo, Segmented, Select, Spinner, Stepper, Textarea } from '../components/ui'
import { api } from '../lib/api'
import { toApiItems, useCart } from '../lib/cart'
import { cents, decimal, money, paymentLabel, phone as fmtPhone } from '../lib/format'
import type { Fulfillment, PaymentMethod, PublicStore, Quote, Zone } from '../lib/types'
import { rememberOrder, saveCustomer, savedCustomer } from './recent'

const maskPhone = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

const paymentHint: Record<PaymentMethod, string> = {
  pix_online: 'QR Code na próxima tela',
  pix_on_delivery: 'Paga ao receber',
  card_on_delivery: 'Maquininha na entrega',
  cash: 'Avise se precisa de troco',
}

export default function CheckoutPage() {
  const cart = useCart()
  const nav = useNavigate()
  const saved = useMemo(savedCustomer, [])

  const [store, setStore] = useState<PublicStore | null>(null)
  const [zones, setZones] = useState<Zone[]>([])
  const [loadErr, setLoadErr] = useState<string | null>(null)

  const [fulfillment, setFulfillment] = useState<Fulfillment>('delivery')
  const [zoneId, setZoneId] = useState(saved?.zoneId ?? '')
  const [street, setStreet] = useState(saved?.street ?? '')
  const [number, setNumber] = useState(saved?.number ?? '')
  const [complement, setComplement] = useState(saved?.complement ?? '')
  const [reference, setReference] = useState(saved?.reference ?? '')
  const [name, setName] = useState(saved?.name ?? '')
  const [phone, setPhone] = useState(saved?.phone ? maskPhone(saved.phone) : '')
  const [email, setEmail] = useState(saved?.email ?? '')
  const [payment, setPayment] = useState<PaymentMethod | ''>('')
  const [needsChange, setNeedsChange] = useState(false)
  const [changeFor, setChangeFor] = useState('')
  const [notes, setNotes] = useState('')
  // Quem já pediu neste celular vê endereço e dados resumidos; "Trocar" abre o formulário.
  // Decidido só na abertura: o formulário não pode fechar sozinho enquanto a pessoa digita.
  const [editAddr, setEditAddr] = useState(() => !(saved?.zoneId && saved.street && saved.number))
  const [editMe, setEditMe] = useState(() => !(saved?.name && saved.phone))
  // couponInput = o que está no campo; coupon = o que o cliente mandou aplicar
  // (só esse vai para a cotação, para não consultar a cada letra digitada)
  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState('')

  const [quote, setQuote] = useState<Quote | null>(null)
  // A sacola mudou e o total ainda é o antigo: segura o envio até a cotação nova chegar.
  const [quoting, setQuoting] = useState(false)
  const [quoteErr, setQuoteErr] = useState<string | null>(null)
  const [submitErr, setSubmitErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)

  useEffect(() => {
    Promise.all([api<PublicStore>('/api/public/store'), api<Zone[]>('/api/public/zones')])
      .then(([s, z]) => {
        setStore(s); setZones(z)
        if (!s.accepts_delivery) setFulfillment('pickup')
        if (s.payment_methods.length === 1) setPayment(s.payment_methods[0])
        if (saved?.zoneId && !z.some(x => x.id === saved.zoneId)) setZoneId('')
      })
      .catch(e => setLoadErr(e.message))
  }, [saved])

  // Recalcula no servidor a cada mudança — o total mostrado é sempre o que vai ser cobrado
  const itemsKey = JSON.stringify(toApiItems(cart.lines))
  useEffect(() => {
    if (!cart.lines.length) return
    let alive = true  // resposta atrasada não pode sobrescrever a mais nova
    setQuoting(true)
    const t = setTimeout(() => {
      api<Quote>('/api/public/cart/quote', {
        method: 'POST',
        json: {
          fulfillment, zone_id: fulfillment === 'delivery' && zoneId ? zoneId : null,
          items: JSON.parse(itemsKey), coupon_code: coupon || null,
        },
      })
        .then(q => { if (alive) { setQuote(q); setQuoteErr(null) } })
        .catch(e => { if (alive) { setQuote(null); setQuoteErr(e.message) } })
        .finally(() => { if (alive) setQuoting(false) })
    }, 250)
    return () => { alive = false; clearTimeout(t) }
  }, [itemsKey, fulfillment, zoneId, coupon, cart.lines.length])

  if (loadErr) return <Shell><ErrorNote>{loadErr}</ErrorNote></Shell>
  if (!store) return <Spinner />

  if (!cart.lines.length) {
    return (
      <Shell>
        <div className="py-16 text-center">
          <p className="text-lg">Sua sacola está vazia.</p>
          <Link to="/" className="mt-4 inline-flex min-h-11 items-center font-bold text-brand underline">Ver o cardápio</Link>
        </div>
      </Shell>
    )
  }

  const digits = phone.replace(/\D/g, '')
  const errors = {
    zone: fulfillment === 'delivery' && !zoneId ? 'Escolha o bairro' : null,
    street: fulfillment === 'delivery' && street.trim().length < 2 ? 'Informe a rua' : null,
    number: fulfillment === 'delivery' && !number.trim() ? 'Informe o número (ou "s/n")' : null,
    name: name.trim().length < 2 ? 'Informe seu nome' : null,
    phone: digits.length < 10 ? 'Telefone com DDD' : null,
    email: payment === 'pix_online' && !/^\S+@\S+\.\S+$/.test(email) ? 'O banco pede um e-mail para gerar o Pix' : null,
    payment: !payment ? 'Escolha como vai pagar' : null,
    change: payment === 'cash' && needsChange && quote && !(cents(decimal(changeFor)) > cents(quote.total))
      ? `Precisa ser maior que ${money(quote.total)}` : null,
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const show = (e: string | null) => (tried ? e : null)
  // bairro salvo que saiu da lista de entrega → reabre o formulário para escolher outro
  const showAddrForm = editAddr || !zoneId
  const showMeForm = editMe
  const zone = zones.find(z => z.id === zoneId)

  const submit = async () => {
    setTried(true); setSubmitErr(null)
    if (hasErrors || !quote || quoting || quote.below_minimum) return
    setBusy(true)
    try {
      const res = await api<{ code: number; tracking_token: string }>('/api/public/orders', {
        method: 'POST',
        json: {
          fulfillment,
          customer_name: name.trim(),
          customer_phone: digits,
          customer_email: email.trim() || null,
          address: fulfillment === 'delivery'
            ? { zone_id: zoneId, street: street.trim(), number: number.trim(), complement: complement.trim() || null, reference: reference.trim() || null }
            : null,
          payment_method: payment,
          change_for: payment === 'cash' && needsChange ? decimal(changeFor) : null,
          notes: notes.trim() || null,
          items: toApiItems(cart.lines),
          // Só o cupom que a cotação aceitou: o desconto que o cliente viu é o que vai valer
          coupon_code: quote.coupon_code,
        },
      })
      saveCustomer({ name: name.trim(), phone: digits, email: email.trim(), zoneId, street, number, complement, reference })
      rememberOrder(res.code, res.tracking_token)
      cart.clear()
      nav(`/pedido/${res.tracking_token}`, { replace: true })
    } catch (e) {
      setSubmitErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell>
      <Card className="py-1.5">
        <ul className="divide-y divide-line">
          {cart.lines.map(l => (
            <li key={l.key} className="flex items-center gap-3 py-3">
              <Photo src={l.imageUrl ?? null} className="size-14 shrink-0 rounded-2xl" iconSize={22} />
              <div className="min-w-0 flex-1">
                <p className="font-bold leading-tight">{l.name}</p>
                {l.optionNames.length > 0 && <p className="mt-0.5 text-[13px] text-ink-2">{l.optionNames.join(', ')}</p>}
                {l.notes && <p className="text-[13px] italic text-ink-2">“{l.notes}”</p>}
                <p className="tabular mt-1 text-sm font-bold">{money(l.unitCents / 100)}</p>
              </div>
              <Stepper value={l.quantity} onChange={q => cart.setQty(l.key, q)} min={0} label={`Quantidade de ${l.name}`} />
            </li>
          ))}
        </ul>
        <Link to="/" className="inline-flex min-h-11 items-center text-sm font-bold text-brand">+ Adicionar mais itens</Link>
      </Card>

      <Card className="mt-3">
        <Segmented label="Como você quer receber?" value={fulfillment} onChange={setFulfillment}
          options={[
            { value: 'delivery', label: 'Entrega', disabled: !store.accepts_delivery },
            { value: 'pickup', label: 'Retirar no local', disabled: !store.accepts_pickup },
          ]} />

        {fulfillment === 'pickup' && store.address && (
          <Summary icon={<PinIcon />} title="Retirada no local" sub={store.address} />
        )}

        {fulfillment === 'delivery' && !showAddrForm && (
          <Summary icon={<PinIcon />} title={`${street}, ${number}${complement ? ` — ${complement}` : ''}`}
            sub={`${zone?.name ?? ''} · entrega ${quote ? money(quote.delivery_fee) : '…'}`}
            onChange={() => setEditAddr(true)} />
        )}
        {fulfillment === 'delivery' && showAddrForm && (
          <div className="mt-4 grid grid-cols-6 gap-3">
            <Field label="Bairro" error={show(errors.zone)} className="col-span-6">
              <Select value={zoneId} onChange={e => setZoneId(e.target.value)}>
                <option value="">Selecione…</option>
                {zones.map(z => <option key={z.id} value={z.id}>{z.name} (entrega {money(z.fee)})</option>)}
              </Select>
            </Field>
            {zones.length === 0 && <p className="col-span-6 text-sm text-danger">Nenhum bairro com entrega cadastrado. Escolha retirada.</p>}
            <Field label="Rua" error={show(errors.street)} className="col-span-4">
              <Input value={street} onChange={e => setStreet(e.target.value)} autoComplete="address-line1" />
            </Field>
            <Field label="Número" error={show(errors.number)} className="col-span-2">
              <Input value={number} onChange={e => setNumber(e.target.value)} inputMode="numeric" />
            </Field>
            <Field label="Complemento" className="col-span-6">
              <Input value={complement} onChange={e => setComplement(e.target.value)} placeholder="Apto, bloco, casa dos fundos…" />
            </Field>
            <Field label="Ponto de referência" className="col-span-6">
              <Input value={reference} onChange={e => setReference(e.target.value)} placeholder="Ex.: em frente à padaria" />
            </Field>
          </div>
        )}

        <div className="mt-4 border-t border-line pt-1">
          {!showMeForm ? (
            <Summary icon={<PersonIcon />} title={name} sub={`${fmtPhone(digits)} · lembrado neste celular`} onChange={() => setEditMe(true)} />
          ) : (
            <div className="mt-3 grid gap-3">
              <Field label="Seu nome" error={show(errors.name)}>
                <Input value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
              </Field>
              <Field label="Celular (WhatsApp)" error={show(errors.phone)} hint="Para a loja te avisar se precisar.">
                <Input value={phone} onChange={e => setPhone(maskPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="(38) 99999-9999" />
              </Field>
            </div>
          )}
        </div>
      </Card>

      <Card className="mt-3">
        <h2 className="mb-3 text-[17px] font-bold">Pagamento</h2>
        {store.payment_methods.length === 0 && <p className="text-sm text-danger">A loja está sem forma de pagamento disponível. Fale com ela antes de pedir.</p>}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Forma de pagamento">
          {store.payment_methods.map(m => (
            <button key={m} type="button" role="radio" aria-checked={payment === m} onClick={() => setPayment(m)}
              className={`flex min-h-16 flex-col justify-center rounded-2xl px-3 py-2.5 text-left transition ${
                payment === m ? 'bg-brand-soft ring-2 ring-inset ring-brand' : 'bg-page hover:bg-surface-2'}`}>
              <span className="font-bold">{paymentLabel[m]}</span>
              <span className="text-xs text-ink-2">{paymentHint[m]}</span>
            </button>
          ))}
        </div>
        {show(errors.payment) && <p className="mt-2 text-sm font-bold text-danger">{errors.payment}</p>}

        {payment === 'pix_online' && (
          <Field label="E-mail" error={show(errors.email)} className="mt-4" hint="O banco exige um e-mail para emitir o Pix.">
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
          </Field>
        )}
        {payment === 'cash' && (
          <div className="mt-4 grid gap-3">
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={needsChange} onChange={e => setNeedsChange(e.target.checked)} className="size-5 accent-[var(--color-brand)]" />
              Vou precisar de troco
            </label>
            {needsChange && (
              <Field label="Troco para quanto?" error={show(errors.change)}>
                <Input value={changeFor} onChange={e => setChangeFor(e.target.value.replace(/[^\d,.]/g, ''))} inputMode="decimal" placeholder="Ex.: 100" />
              </Field>
            )}
          </div>
        )}
      </Card>

      {quote?.coupon_code ? (
        <div className="mt-3 flex min-h-14 items-center gap-3 rounded-[20px] bg-ok-soft pr-2 pl-4 ring-[1.5px] ring-inset ring-ok">
          <TagIcon />
          <span className="flex-1"><b>{quote.coupon_code}</b> aplicado: −{money(quote.discount)}</span>
          <Button variant="quiet" className="min-h-10" onClick={() => { setCoupon(''); setCouponInput('') }}>Remover cupom</Button>
        </div>
      ) : (
        <Card className="mt-3">
          <form className="flex items-start gap-2" onSubmit={e => { e.preventDefault(); setCoupon(couponInput.trim()) }}>
            <Field label="Cupom de desconto" className="flex-1" error={coupon && couponInput.trim() === coupon ? quote?.coupon_error : null}>
              <Input value={couponInput} onChange={e => setCouponInput(e.target.value.toUpperCase())}
                autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={30} placeholder="Opcional" />
            </Field>
            <Button type="submit" className="mt-7 min-h-12" disabled={!couponInput.trim()}>Aplicar cupom</Button>
          </form>
        </Card>
      )}

      <Card className="mt-3">
        <label className="block">
          <span className="text-[17px] font-bold">Observação para a loja</span>
          <Textarea rows={2} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Opcional" className="mt-2" />
        </label>
      </Card>

      <Card className="mt-3">
        {quoteErr && <ErrorNote>{quoteErr}</ErrorNote>}
        {quote && (
          <dl className="tabular grid grid-cols-[1fr_auto] gap-y-2">
            <dt className="text-ink-2">Itens</dt><dd>{money(quote.subtotal)}</dd>
            {fulfillment === 'delivery' && (<><dt className="text-ink-2">Entrega{zone ? ` (${zone.name})` : ''}</dt><dd>{zoneId ? money(quote.delivery_fee) : 'escolha o bairro'}</dd></>)}
            {Number(quote.discount) > 0 && (<><dt className="text-ink-2">Desconto ({quote.coupon_code})</dt><dd className="font-bold text-ok">−{money(quote.discount)}</dd></>)}
            <dt className="mt-1 border-t border-line pt-3 text-lg font-bold">Total</dt>
            <dd className="mt-1 border-t border-line pt-3 text-lg font-bold">{money(quote.total)}</dd>
          </dl>
        )}
        {quote?.below_minimum && (
          <p className="mt-3 text-sm font-bold text-danger">O pedido mínimo é {money(quote.min_order_value)} em itens. Falta {money((cents(quote.min_order_value) - cents(quote.subtotal)) / 100)}.</p>
        )}
        {quote && <p className="mt-3 text-sm text-ink-2">Previsão: cerca de {quote.estimated_minutes} min depois que a loja aceitar.</p>}
      </Card>

      {submitErr && <div className="mt-4"><ErrorNote>{submitErr}</ErrorNote></div>}
      {tried && hasErrors && !submitErr && <p className="mt-4 text-sm font-bold text-danger">Confira os campos marcados acima.</p>}

      <div className="sticky bottom-0 -mx-4 mt-4 bg-page/95 px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur">
        <Button variant="primary" className="min-h-15 w-full justify-between rounded-[20px] px-5 text-base shadow-float" busy={busy}
          disabled={!store.is_open_now || !quote || quoting || quote.below_minimum} onClick={submit}>
          {store.is_open_now
            ? <><span>Fazer pedido</span>{quote && <span className="tabular">{money(quote.total)}</span>}</>
            : <span className="w-full text-center">Loja fechada agora</span>}
        </Button>
      </div>
    </Shell>
  )
}

function Summary({ icon, title, sub, onChange }: { icon: ReactNode; title: string; sub: string; onChange?: () => void }) {
  return (
    <div className="mt-3 flex items-center gap-3">
      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{title}</span>
        <span className="block truncate text-[13px] text-ink-2">{sub}</span>
      </span>
      {onChange && <button type="button" onClick={onChange} className="min-h-11 px-1 text-sm font-bold text-brand">Trocar</button>}
    </div>
  )
}

const iconProps = { width: 20, height: 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const PinIcon = () => <svg {...iconProps}><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /><circle cx="12" cy="10" r="2.5" /></svg>
const PersonIcon = () => <svg {...iconProps}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>
const TagIcon = () => <svg aria-hidden {...iconProps} className="shrink-0 text-ok"><path d="M20 12l-8 8-9-9V3h8z" /><circle cx="7.5" cy="7.5" r="1.5" /></svg>

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 bg-page/90 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-1 px-2 py-2">
          <Link to="/" className="grid size-11 place-items-center rounded-full text-ink hover:bg-surface" aria-label="Voltar ao cardápio">
            <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 6l-6 6 6 6" /></svg>
          </Link>
          <h1 className="text-[1.7rem] uppercase">Sacola</h1>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-4 pb-4">{children}</main>
    </div>
  )
}
