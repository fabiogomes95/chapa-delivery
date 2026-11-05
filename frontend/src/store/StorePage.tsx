import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Button, ErrorNote, Sheet, Spinner, Stepper, Textarea } from '../components/ui'
import { api } from '../lib/api'
import { useCart } from '../lib/cart'
import { cents, fromCents, money } from '../lib/format'
import type { OptionGroup, PublicCategory, PublicItem, PublicStore } from '../lib/types'
import { lastOrder } from './recent'

export default function StorePage() {
  const [store, setStore] = useState<PublicStore | null>(null)
  const [menu, setMenu] = useState<PublicCategory[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<PublicItem | null>(null)
  const cart = useCart()
  const nav = useNavigate()
  const recent = lastOrder()

  useEffect(() => {
    Promise.all([api<PublicStore>('/api/public/store'), api<PublicCategory[]>('/api/public/menu')])
      .then(([s, m]) => { setStore(s); setMenu(m); document.title = s.name })
      .catch(e => setError(e.message))
  }, [])

  if (error) return <div className="mx-auto max-w-2xl p-5"><ErrorNote>{error}</ErrorNote></div>
  if (!store || !menu) return <Spinner label="Abrindo o cardápio" />

  return (
    <div className="min-h-dvh pb-28">
      <header className="bg-brand text-white">
        <div className="mx-auto max-w-2xl px-5 pt-8 pb-6">
          <div className="flex items-start gap-4">
            {store.logo_url && <img src={store.logo_url} alt="" className="size-16 rounded-2xl bg-white object-cover" />}
            <div className="min-w-0">
              <h1 className="text-[2.1rem] font-extrabold">{store.name}</h1>
              {store.tagline && <p className="mt-1 text-white/80">{store.tagline}</p>}
            </div>
          </div>
          <p className={`mt-5 inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold ${store.is_open_now ? 'bg-white/12 text-white' : 'bg-danger text-white'}`}>
            <span className={`size-2 rounded-full ${store.is_open_now ? 'bg-accent' : 'bg-white'}`} aria-hidden />
            {store.is_open_now
              ? `Aberto agora. Fica pronto em cerca de ${store.prep_time_minutes} min`
              : (store.closed_message || 'Fechado no momento')}
          </p>
          {Number(store.min_order_value) > 0 && (
            <p className="mt-2 text-sm text-white/70">Pedido mínimo de {money(store.min_order_value)}</p>
          )}
        </div>
      </header>

      {recent && (
        <Link to={`/pedido/${recent.token}`} className="block border-b border-line bg-brand-soft">
          <span className="mx-auto flex max-w-2xl items-center justify-between px-5 py-3 text-sm">
            <span>Seu pedido <b className="tabular">#{recent.code}</b> está em andamento</span>
            <span className="font-bold text-brand">Acompanhar</span>
          </span>
        </Link>
      )}

      <nav className="sticky top-0 z-20 border-b border-line bg-page/95 backdrop-blur" aria-label="Categorias">
        <div className="mx-auto flex max-w-2xl gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none]">
          {menu.map(c => (
            <a key={c.id} href={`#cat-${c.id}`}
              className="shrink-0 rounded-full border border-line bg-surface px-4 py-2 text-sm font-bold text-ink-2 hover:border-brand hover:text-brand">
              {c.name}
            </a>
          ))}
        </div>
      </nav>

      <main className="mx-auto max-w-2xl px-5">
        {menu.length === 0 && <p className="py-16 text-center text-ink-2">O cardápio ainda está sendo montado. Volte daqui a pouco.</p>}
        {menu.map(c => (
          <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-20 pt-8">
            <h2 className="text-2xl font-bold">{c.name}</h2>
            {c.description && <p className="mt-1 text-ink-2">{c.description}</p>}
            <ul className="mt-3 divide-y divide-line">
              {c.items.map(i => (
                <li key={i.id}>
                  <button
                    onClick={() => i.is_available && setOpen(i)} disabled={!i.is_available}
                    className="flex w-full gap-4 py-4 text-left disabled:cursor-default"
                  >
                    <span className="min-w-0 flex-1">
                      <span className={`block font-bold ${i.is_available ? '' : 'text-ink-3'}`}>{i.name}</span>
                      {i.description && <span className="mt-0.5 line-clamp-2 block text-sm text-ink-2">{i.description}</span>}
                      <span className="mt-1.5 block">
                        {i.is_available
                          ? <span className="tabular font-bold text-brand">{money(i.price)}</span>
                          : <span className="text-sm font-bold text-danger">Esgotado hoje</span>}
                      </span>
                    </span>
                    {i.image_url && (
                      <img src={i.image_url} alt="" loading="lazy"
                        className={`size-24 shrink-0 rounded-2xl object-cover ${i.is_available ? '' : 'grayscale opacity-60'}`} />
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {store.address && <p className="mt-12 text-sm text-ink-3">{store.address}</p>}
      </main>

      {open && <ItemSheet item={open} canOrder={store.is_open_now} onClose={() => setOpen(null)} />}

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button onClick={() => nav('/sacola')}
            className="mx-auto flex min-h-14 w-full max-w-2xl items-center justify-between rounded-2xl bg-accent px-5 font-bold text-accent-ink shadow-lg shadow-black/15">
            <span>Ver sacola ({cart.count})</span>
            <span className="tabular">{money(fromCents(cart.totalCents))}</span>
          </button>
        </div>
      )}
    </div>
  )
}

function groupRule(g: OptionGroup): string {
  if (g.min === 1 && g.max === 1) return 'Escolha 1'
  if (g.min > 0) return g.min === g.max ? `Escolha ${g.min}` : `Escolha de ${g.min} a ${g.max}`
  return g.max === 1 ? 'Opcional' : `Até ${g.max}`
}

function ItemSheet({ item, canOrder, onClose }: { item: PublicItem; canOrder: boolean; onClose: () => void }) {
  const cart = useCart()
  const [chosen, setChosen] = useState<string[]>(() =>
    // grupo obrigatório de escolha única com uma opção só já vem marcado
    item.option_groups.filter(g => g.min === 1 && g.options.length === 1).map(g => g.options[0].id))
  const [qty, setQty] = useState(1)
  const [notes, setNotes] = useState('')
  const [tried, setTried] = useState(false)

  const countIn = (g: OptionGroup) => g.options.filter(o => chosen.includes(o.id)).length
  const missing = item.option_groups.filter(g => countIn(g) < g.min)

  const toggle = (g: OptionGroup, id: string) => {
    setChosen(prev => {
      const inGroup = g.options.map(o => o.id)
      if (g.max === 1) return [...prev.filter(x => !inGroup.includes(x)), id]
      if (prev.includes(id)) return prev.filter(x => x !== id)
      if (countIn(g) >= g.max) return prev
      return [...prev, id]
    })
  }

  const unit = useMemo(() => cents(item.price) + item.option_groups
    .flatMap(g => g.options).filter(o => chosen.includes(o.id)).reduce((s, o) => s + cents(o.price), 0), [item, chosen])

  const submit = () => {
    setTried(true)
    if (missing.length) return
    cart.add(item, chosen, qty, notes)
    onClose()
  }

  return (
    <Sheet open onClose={onClose} title={item.name}
      footer={
        canOrder ? (
          <div className="flex items-center gap-3">
            <Stepper value={qty} onChange={setQty} min={1} label="Quantidade" />
            <Button variant="primary" className="flex-1" onClick={submit}>
              Adicionar <span className="tabular">{money(fromCents(unit * qty))}</span>
            </Button>
          </div>
        ) : <p className="text-center text-sm text-ink-2">A loja está fechada agora — dá pra olhar o cardápio, mas não pedir.</p>
      }>
      {item.image_url && <img src={item.image_url} alt="" className="mb-4 aspect-[16/10] w-full rounded-2xl object-cover" />}
      {item.description && <p className="text-ink-2">{item.description}</p>}
      <p className="tabular mt-2 font-bold text-brand">{money(item.price)}</p>

      {item.option_groups.map(g => {
        const bad = tried && countIn(g) < g.min
        return (
          <fieldset key={g.id} className="mt-6">
            <legend className="flex w-full items-baseline justify-between gap-3">
              <span className="font-bold">{g.name}</span>
              <span className={`text-sm ${bad ? 'font-bold text-danger' : 'text-ink-3'}`}>{groupRule(g)}</span>
            </legend>
            <div className="mt-2 divide-y divide-line rounded-2xl border border-line">
              {g.options.map(o => {
                const on = chosen.includes(o.id)
                const full = !on && g.max > 1 && countIn(g) >= g.max
                return (
                  <label key={o.id} className={`flex min-h-12 cursor-pointer items-center gap-3 px-4 ${full ? 'opacity-45' : ''}`}>
                    <input type={g.max === 1 ? 'radio' : 'checkbox'} name={g.id} checked={on} disabled={full}
                      onChange={() => toggle(g, o.id)} className="size-5 accent-[var(--color-brand)]" />
                    <span className="flex-1">{o.name}</span>
                    {Number(o.price) > 0 && <span className="tabular text-sm text-ink-2">+ {money(o.price)}</span>}
                  </label>
                )
              })}
            </div>
          </fieldset>
        )
      })}

      <label className="mt-6 block">
        <span className="font-bold">Alguma observação?</span>
        <Textarea rows={2} maxLength={300} value={notes} onChange={e => setNotes(e.target.value)}
          placeholder="Ex.: sem cebola, molho à parte" className="mt-2" />
      </label>
      {tried && missing.length > 0 && <p className="mt-3 text-sm text-danger">Falta escolher: {missing.map(g => g.name).join(', ')}.</p>}
    </Sheet>
  )
}
