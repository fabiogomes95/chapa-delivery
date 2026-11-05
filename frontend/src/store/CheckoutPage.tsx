import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, ErrorNote, Field, Input, Select, Spinner, Stepper, Textarea } from '../components/ui'
import { api } from '../lib/api'
import { toApiItems, useCart } from '../lib/cart'
import { cents, money, paymentLabel } from '../lib/format'
import type { Fulfillment, PaymentMethod, PublicStore, Quote, Zone } from '../lib/types'
import { rememberOrder, saveCustomer, savedCustomer } from './recent'

const maskPhone = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 11)
  if (d.length <= 2) return d
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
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
  // couponInput = o que está no campo; coupon = o que o cliente mandou aplicar
  // (só esse vai para a cotação, para não consultar a cada letra digitada)
  const [couponInput, setCouponInput] = useState('')
  const [coupon, setCoupon] = useState('')

  const [quote, setQuote] = useState<Quote | null>(null)
  const [quoteErr, setQuoteErr] = useState<string | null>(null)
  const [submitErr, setSubmitErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tried, setTried] = useState(false)

  useEffect(() => {
    Promise.all([api<PublicStore>('/api/public/store'), api<Zone[]>('/api/public/zones')])
      .then(([s, z]) => {
        setStore(s); setZones(z)
        if (!s.accepts_delivery) setFulfillment('pickup')
        if (saved?.zoneId && !z.some(x => x.id === saved.zoneId)) setZoneId('')
      })
      .catch(e => setLoadErr(e.message))
  }, [saved])

  // Recalcula no servidor a cada mudança — o total mostrado é sempre o que vai ser cobrado
  const itemsKey = JSON.stringify(toApiItems(cart.lines))
  useEffect(() => {
    if (!cart.lines.length) return
    const t = setTimeout(() => {
      api<Quote>('/api/public/cart/quote', {
        method: 'POST',
        json: {
          fulfillment, zone_id: fulfillment === 'delivery' && zoneId ? zoneId : null,
          items: JSON.parse(itemsKey), coupon_code: coupon || null,
        },
      }).then(q => { setQuote(q); setQuoteErr(null) }).catch(e => { setQuote(null); setQuoteErr(e.message) })
    }, 250)
    return () => clearTimeout(t)
  }, [itemsKey, fulfillment, zoneId, coupon, cart.lines.length])

  if (loadErr) return <Shell><ErrorNote>{loadErr}</ErrorNote></Shell>
  if (!store) return <Spinner />

  if (!cart.lines.length) {
    return (
      <Shell>
        <div className="py-16 text-center">
          <p className="text-lg">Sua sacola está vazia.</p>
          <Link to="/" className="mt-4 inline-block font-bold text-brand underline">Ver o cardápio</Link>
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
    change: payment === 'cash' && needsChange && quote && cents(changeFor || 0) <= cents(quote.total)
      ? `Precisa ser maior que ${money(quote.total)}` : null,
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const show = (e: string | null) => (tried ? e : null)

  const submit = async () => {
    setTried(true); setSubmitErr(null)
    if (hasErrors || !quote || quote.below_minimum) return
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
          change_for: payment === 'cash' && needsChange ? changeFor.replace(',', '.') : null,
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
      <Section title="Sua sacola">
        <ul className="divide-y divide-line">
          {cart.lines.map(l => (
            <li key={l.key} className="flex items-start gap-3 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">{l.name}</p>
                {l.optionNames.length > 0 && <p className="text-sm text-ink-2">{l.optionNames.join(', ')}</p>}
                {l.notes && <p className="text-sm italic text-ink-2">“{l.notes}”</p>}
                <p className="tabular mt-1 text-sm text-ink-2">{money(l.unitCents / 100)} cada</p>
              </div>
              <Stepper value={l.quantity} onChange={q => cart.setQty(l.key, q)} min={0} label={`Quantidade de ${l.name}`} />
            </li>
          ))}
        </ul>
        <Link to="/" className="mt-2 inline-block text-sm font-bold text-brand">Adicionar mais itens</Link>
      </Section>

      <Section title="Como você quer receber?">
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {(['delivery', 'pickup'] as const).map(f => {
            const allowed = f === 'delivery' ? store.accepts_delivery : store.accepts_pickup
            return (
              <button key={f} type="button" role="radio" aria-checked={fulfillment === f} disabled={!allowed}
                onClick={() => setFulfillment(f)}
                className={`min-h-14 rounded-xl border-2 px-3 font-bold disabled:opacity-40 ${fulfillment === f ? 'border-brand bg-brand-soft text-brand' : 'border-line bg-surface'}`}>
                {f === 'delivery' ? 'Entrega' : 'Retirar no local'}
              </button>
            )
          })}
        </div>
        {fulfillment === 'pickup' && store.address && <p className="mt-3 text-sm text-ink-2">Retirada em: {store.address}</p>}

        {fulfillment === 'delivery' && (
          <div className="mt-4 grid grid-cols-6 gap-3">
            <Field label="Bairro" error={show(errors.zone)} className="col-span-6">
              <Select value={zoneId} onChange={e => setZoneId(e.target.value)}>
                <option value="">Selecione…</option>
                {zones.map(z => <option key={z.id} value={z.id}>{z.name} (entrega {money(z.fee)})</option>)}
              </Select>
            </Field>
            {zones.length === 0 && <p className="col-span-6 text-sm text-danger">Nenhum bairro com entrega cadastrado — escolha retirada.</p>}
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
      </Section>

      <Section title="Seus dados">
        <div className="grid gap-3">
          <Field label="Nome" error={show(errors.name)}>
            <Input value={name} onChange={e => setName(e.target.value)} autoComplete="name" />
          </Field>
          <Field label="Celular (WhatsApp)" error={show(errors.phone)} hint="Para a loja te avisar se precisar.">
            <Input value={phone} onChange={e => setPhone(maskPhone(e.target.value))} inputMode="tel" autoComplete="tel" placeholder="(84) 99999-9999" />
          </Field>
        </div>
      </Section>

      <Section title="Pagamento">
        <div className="grid gap-2" role="radiogroup">
          {store.payment_methods.map(m => (
            <label key={m} className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 ${payment === m ? 'border-brand bg-brand-soft' : 'border-line bg-surface'}`}>
              <input type="radio" name="pay" checked={payment === m} onChange={() => setPayment(m)} className="size-5 accent-[var(--color-brand)]" />
              <span className="flex-1 font-bold">{paymentLabel[m]}</span>
              {m === 'pix_online' && <span className="text-sm text-ink-2">QR Code na próxima tela</span>}
            </label>
          ))}
        </div>
        {show(errors.payment) && <p className="mt-2 text-sm text-danger">{errors.payment}</p>}

        {payment === 'pix_online' && (
          <Field label="E-mail" error={show(errors.email)} className="mt-4" hint="O banco exige um e-mail para emitir o Pix.">
            <Input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
          </Field>
        )}
        {payment === 'cash' && (
          <div className="mt-4 grid gap-3">
            <label className="flex items-center gap-3">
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
      </Section>

      <Section title="Observação para a loja">
        <Textarea rows={2} maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} placeholder="Opcional" />
      </Section>

      <Section title="Cupom de desconto">
        {quote?.coupon_code ? (
          <div className="flex min-h-12 items-center gap-3 rounded-xl border-2 border-ok bg-ok-soft px-4">
            <span className="flex-1"><b>{quote.coupon_code}</b> aplicado: −{money(quote.discount)}</span>
            <Button variant="quiet" className="min-h-9" onClick={() => { setCoupon(''); setCouponInput('') }}>Remover cupom</Button>
          </div>
        ) : (
          <form className="flex items-start gap-2" onSubmit={e => { e.preventDefault(); setCoupon(couponInput.trim()) }}>
            <Field label="Código do cupom" className="flex-1" error={coupon && couponInput.trim() === coupon ? quote?.coupon_error : null}>
              <Input value={couponInput} onChange={e => setCouponInput(e.target.value.toUpperCase())}
                autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={30} placeholder="Opcional" />
            </Field>
            <Button type="submit" className="mt-6" disabled={!couponInput.trim()}>Aplicar cupom</Button>
          </form>
        )}
      </Section>

      <section className="mt-6 rounded-2xl bg-surface p-5">
        {quoteErr && <ErrorNote>{quoteErr}</ErrorNote>}
        {quote && (
          <dl className="tabular grid grid-cols-[1fr_auto] gap-y-1.5">
            <dt className="text-ink-2">Itens</dt><dd>{money(quote.subtotal)}</dd>
            {fulfillment === 'delivery' && (<><dt className="text-ink-2">Entrega</dt><dd>{zoneId ? money(quote.delivery_fee) : 'escolha o bairro'}</dd></>)}
            {Number(quote.discount) > 0 && (<><dt className="text-ink-2">Desconto ({quote.coupon_code})</dt><dd className="text-ok">−{money(quote.discount)}</dd></>)}
            <dt className="mt-2 text-lg font-bold">Total</dt><dd className="mt-2 text-lg font-bold">{money(quote.total)}</dd>
          </dl>
        )}
        {quote?.below_minimum && (
          <p className="mt-3 text-sm text-danger">O pedido mínimo é {money(quote.min_order_value)} em itens. Falta {money((cents(quote.min_order_value) - cents(quote.subtotal)) / 100)}.</p>
        )}
        {quote && <p className="mt-3 text-sm text-ink-2">Previsão: cerca de {quote.estimated_minutes} min depois que a loja aceitar.</p>}
      </section>

      {submitErr && <div className="mt-4"><ErrorNote>{submitErr}</ErrorNote></div>}
      {tried && hasErrors && !submitErr && <p className="mt-4 text-sm text-danger">Confira os campos marcados acima.</p>}

      <div className="sticky bottom-0 mt-6 bg-page pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button variant="primary" className="min-h-14 w-full text-base" busy={busy}
          disabled={!store.is_open_now || !quote || quote.below_minimum} onClick={submit}>
          {store.is_open_now ? `Fazer pedido${quote ? ` de ${money(quote.total)}` : ''}` : 'Loja fechada agora'}
        </Button>
      </div>
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-20 border-b border-line bg-surface">
        <div className="mx-auto flex max-w-2xl items-center gap-2 px-3 py-2">
          <Link to="/" className="grid size-11 place-items-center rounded-full text-2xl text-brand hover:bg-surface-2" aria-label="Voltar ao cardápio">‹</Link>
          <h1 className="text-xl font-bold">Finalizar pedido</h1>
        </div>
      </header>
      <main className="mx-auto max-w-2xl px-5 pb-6">{children}</main>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-3 text-lg font-bold">{title}</h2>
      {children}
    </section>
  )
}
