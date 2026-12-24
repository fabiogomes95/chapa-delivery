// Cardápio da loja, a página que o cliente abre.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { StoreLogo } from '../components/BrandMark'
import { Button, CloseButton, ErrorNote, Photo, Sheet, Spinner, Stepper, Textarea } from '../components/ui'
import { api } from '../lib/api'
import { useCart } from '../lib/cart'
import { cents, fromCents, money } from '../lib/format'
import type { OptionGroup, PublicCategory, PublicItem, PublicStore } from '../lib/types'
import { lastOrder } from './recent'

const chip = 'inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-[13px] font-bold ring-1 ring-inset ring-line'

export default function StorePage() {
  const [store, setStore] = useState<PublicStore | null>(null)
  const [menu, setMenu] = useState<PublicCategory[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState<PublicItem | null>(null)
  const [active, setActive] = useState<string | null>(null)
  const cart = useCart()
  const nav = useNavigate()
  const recent = lastOrder()
  const tabs = useRef<HTMLDivElement>(null)

  useEffect(() => {
    Promise.all([api<PublicStore>('/api/public/store'), api<PublicCategory[]>('/api/public/menu')])
      .then(([s, m]) => { setStore(s); setMenu(m); setActive(m[0]?.id ?? null); document.title = s.name })
      .catch(e => setError(e.message))
  }, [])

  // Aba da categoria acende conforme a pessoa rola — ela sempre sabe em que parte do cardápio está
  useEffect(() => {
    if (!menu?.length) return
    const obs = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0]
      if (hit) setActive(hit.target.id.replace('cat-', ''))
    }, { rootMargin: '-80px 0px -60% 0px' })
    menu.forEach(c => { const el = document.getElementById(`cat-${c.id}`); if (el) obs.observe(el) })
    return () => obs.disconnect()
  }, [menu])
  useEffect(() => {
    tabs.current?.querySelector(`[data-cat="${active}"]`)?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [active])

  if (error) return <div className="mx-auto max-w-2xl p-5"><ErrorNote>{error}</ErrorNote></div>
  if (!store || !menu) return <Spinner label="Abrindo o cardápio" />

  return (
    <div className="min-h-dvh pb-32">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-2xl flex-col items-center px-5 pt-4 pb-7 text-center">
          <div className="flex min-h-11 self-stretch justify-end">
            {recent && (
              <Link to={`/pedido/${recent.token}`} className={`${chip} min-h-10 hover:bg-surface-2`}>
                <span className="size-2 rounded-full bg-brand" aria-hidden />
                Acompanhar pedido <span className="tabular">#{recent.code}</span>
              </Link>
            )}
          </div>
          <div className="mt-2"><StoreLogo url={store.logo_url} /></div>
          <h1 className="mt-3 text-[2.4rem] uppercase">{store.name}</h1>
          {store.tagline && <p className="mt-1 text-ink-2">{store.tagline}</p>}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <span className={store.is_open_now ? chip : `${chip} bg-danger-soft text-danger ring-danger/40`}>
              <span className={`size-2 rounded-full ${store.is_open_now ? 'bg-ok' : 'bg-danger'}`} aria-hidden />
              {store.is_open_now ? 'Aberto agora' : (store.closed_message || 'Fechado no momento')}
            </span>
            {store.is_open_now && <span className={chip}>Pronto em ~{store.prep_time_minutes} min</span>}
            {Number(store.min_order_value) > 0 && <span className={chip}>Mínimo {money(store.min_order_value)}</span>}
          </div>
        </div>
      </header>

      <nav className="sticky top-0 z-20 bg-page/90 backdrop-blur" aria-label="Categorias">
        <div ref={tabs} className="mx-auto flex max-w-2xl gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none]">
          {menu.map(c => (
            <a key={c.id} href={`#cat-${c.id}`} data-cat={c.id} aria-current={active === c.id ? 'true' : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-4 text-sm font-bold transition ${
                active === c.id ? 'bg-metal text-metal-ink' : 'bg-surface text-ink ring-1 ring-inset ring-line hover:bg-surface-2'}`}>
              {c.name}
            </a>
          ))}
        </div>
      </nav>

      <main className="mx-auto max-w-2xl px-5">
        {menu.length === 0 && <p className="py-16 text-center text-ink-2">O cardápio ainda está sendo montado. Volte daqui a pouco.</p>}
        {menu.map((c, ci) => (
          <section key={c.id} id={`cat-${c.id}`} className="scroll-mt-20 pt-7">
            <h2 className="font-display text-2xl">{c.name}</h2>
            {c.description && <p className="mt-1 text-sm text-ink-2">{c.description}</p>}
            {/* A primeira categoria (o carro-chefe) vai em grade com foto grande; as outras em lista */}
            {ci === 0 ? (
              <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {c.items.map(i => <li key={i.id}><GridCard item={i} onOpen={() => setOpen(i)} /></li>)}
              </ul>
            ) : (
              <ul className="mt-3 grid gap-2.5">
                {c.items.map(i => <li key={i.id}><RowCard item={i} onOpen={() => setOpen(i)} /></li>)}
              </ul>
            )}
          </section>
        ))}

        {store.address && <p className="mt-12 text-center text-sm text-ink-2">{store.address}</p>}
      </main>

      {open && <ItemSheet item={open} canOrder={store.is_open_now} onClose={() => setOpen(null)} />}

      {cart.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button onClick={() => nav('/sacola')}
            className="mx-auto flex min-h-15 w-full max-w-2xl items-center gap-3 rounded-[20px] bg-accent px-2.5 font-bold text-accent-ink shadow-float transition active:scale-[0.99]">
            <span className="tabular grid size-10 place-items-center rounded-2xl bg-accent-ink text-accent">{cart.count}</span>
            <span className="flex-1 text-left">Ver sacola</span>
            <span className="tabular pr-2.5">{money(fromCents(cart.totalCents))}</span>
          </button>
        </div>
      )}
    </div>
  )
}

function Price({ item }: { item: PublicItem }) {
  return item.is_available
    ? <span className="tabular font-bold text-brand">{money(item.price)}</span>
    : <span className="text-sm font-bold text-danger">Esgotado hoje</span>
}

function GridCard({ item, onOpen }: { item: PublicItem; onOpen: () => void }) {
  return (
    <button onClick={() => item.is_available && onOpen()} disabled={!item.is_available}
      className="flex h-full w-full flex-col rounded-[20px] bg-surface p-2 pb-3 text-left shadow-card transition enabled:hover:bg-surface-2 enabled:active:scale-[0.98] disabled:cursor-default">
      <Photo src={item.image_url} className="aspect-[16/10] w-full rounded-2xl" iconSize={34} dim={!item.is_available} />
      <span className={`mx-1 mt-2.5 font-bold leading-tight ${item.is_available ? '' : 'text-ink-3'}`}>{item.name}</span>
      {item.description && <span className="mx-1 mt-1 line-clamp-2 text-[13px] leading-snug text-ink-2">{item.description}</span>}
      <span className="mx-1 mt-auto flex items-center justify-between pt-2.5">
        <Price item={item} />
        {item.is_available && <span aria-hidden className="grid size-8 place-items-center rounded-full bg-metal text-xl leading-none font-bold text-metal-ink">+</span>}
      </span>
    </button>
  )
}

function RowCard({ item, onOpen }: { item: PublicItem; onOpen: () => void }) {
  return (
    <button onClick={() => item.is_available && onOpen()} disabled={!item.is_available}
      className="flex w-full items-center gap-3.5 rounded-[20px] bg-surface p-2.5 text-left shadow-card transition enabled:hover:bg-surface-2 enabled:active:scale-[0.99] disabled:cursor-default">
      <Photo src={item.image_url} className="size-21 shrink-0 rounded-2xl" dim={!item.is_available} />
      <span className="min-w-0 flex-1">
        <span className={`block font-bold ${item.is_available ? '' : 'text-ink-3'}`}>{item.name}</span>
        {item.description && <span className="mt-0.5 line-clamp-2 block text-[13px] text-ink-2">{item.description}</span>}
        <span className="mt-1.5 block"><Price item={item} /></span>
      </span>
    </button>
  )
}

function groupRule(g: OptionGroup): string {
  if (g.min === 1 && g.max === 1) return 'Obrigatório'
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
      // Em grupo opcional, tocar de novo desmarca; no obrigatório, só troca.
      if (prev.includes(id)) return g.min === 1 && g.max === 1 ? prev : prev.filter(x => x !== id)
      if (g.max === 1) return [...prev.filter(x => !inGroup.includes(x)), id]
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
    <Sheet open bare onClose={onClose} title={item.name}
      footer={
        canOrder ? (
          <div className="flex items-center gap-3">
            <Stepper value={qty} onChange={setQty} min={1} label="Quantidade" size="lg" />
            <Button variant="primary" className="min-h-14 flex-1 justify-between px-5 text-base" onClick={submit}>
              <span>Adicionar</span><span className="tabular">{money(fromCents(unit * qty))}</span>
            </Button>
          </div>
        ) : <p className="py-2 text-center text-sm text-ink-2">A loja está fechada agora. Dá pra olhar o cardápio, mas não pedir.</p>
      }>
      <div className="relative">
        <Photo src={item.image_url} className="aspect-[16/10] w-full" iconSize={64} />
        <CloseButton onClick={onClose} className="absolute top-4 left-4 shadow-float" />
      </div>
      <div className="relative -mt-7 rounded-t-[28px] bg-surface px-5 pt-6 pb-4">
        <h2 className="font-display text-[1.9rem] leading-tight uppercase">{item.name}</h2>
        {item.description && <p className="mt-2 text-ink-2">{item.description}</p>}
        <p className="tabular mt-3 text-xl font-bold text-brand">{money(item.price)}</p>

        {item.option_groups.map(g => {
          const bad = tried && countIn(g) < g.min
          return (
            <fieldset key={g.id} className="mt-7">
              <legend className="mb-2 flex w-full items-center justify-between gap-3">
                <span className="text-[17px] font-bold">{g.name}</span>
                <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  bad ? 'bg-danger text-white' : g.min > 0 ? 'bg-metal text-metal-ink' : 'bg-surface-2 text-ink-2'}`}>
                  {groupRule(g)}
                </span>
              </legend>
              <div className="grid gap-2">
                {g.options.map(o => {
                  const on = chosen.includes(o.id)
                  const full = !on && g.max > 1 && countIn(g) >= g.max
                  return (
                    <label key={o.id} className={`flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl px-4 transition ${
                      on ? 'bg-brand-soft ring-2 ring-inset ring-brand' : 'bg-page'} ${full ? 'opacity-45' : ''}`}>
                      <span className={`flex-1 ${on ? 'font-bold' : ''}`}>{o.name}</span>
                      {Number(o.price) > 0 && <span className="tabular text-sm text-ink-2">+ {money(o.price)}</span>}
                      <input type={g.min === 1 && g.max === 1 ? 'radio' : 'checkbox'} name={g.id} checked={on} disabled={full}
                        onChange={() => toggle(g, o.id)} className="size-5 accent-[var(--color-brand)]" />
                    </label>
                  )
                })}
              </div>
            </fieldset>
          )
        })}

        <label className="mt-7 block">
          <span className="text-[17px] font-bold">Alguma observação?</span>
          <Textarea rows={2} maxLength={300} value={notes} onChange={e => setNotes(e.target.value)}
            placeholder="Ex.: sem cebola, molho à parte" className="mt-2" />
        </label>
        {tried && missing.length > 0 && <p className="mt-3 text-sm font-bold text-danger">Falta escolher: {missing.map(g => g.name).join(', ')}.</p>}
      </div>
    </Sheet>
  )
}
