// Cardápio no painel: categorias, itens e opções.
import { useCallback, useEffect, useState } from 'react'
import { useConfirm } from '../components/ConfirmDialog'
import { Button, ErrorNote, Field, Input, Select, Sheet, Spinner, Textarea, Toggle } from '../components/ui'
import { api } from '../lib/api'
import { decimal, money } from '../lib/format'
import type { AdminItem, Category, OptionGroup } from '../lib/types'
import { useAuth } from './auth'

// Id provisório das opções criadas na tela; só precisa ser único dentro do item.
const uid = () => Math.random().toString(36).slice(2, 10)

export default function MenuPage() {
  const { user } = useAuth()
  const isOwner = user?.role === 'owner'
  const [cats, setCats] = useState<Category[] | null>(null)
  const [items, setItems] = useState<AdminItem[]>([])
  const [error, setError] = useState<string | null>(null)
  const [editItem, setEditItem] = useState<Partial<AdminItem> | null>(null)
  const [editCat, setEditCat] = useState<Partial<Category> | null>(null)

  const load = useCallback(async () => {
    try {
      const [c, i] = await Promise.all([api<Category[]>('/api/admin/menu/categories'), api<AdminItem[]>('/api/admin/menu/items')])
      setCats(c); setItems(i); setError(null)
    } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { load() }, [load])

  const toggleAvailable = async (it: AdminItem) => {
    setError(null)
    try {
      const updated = await api<AdminItem>(`/api/admin/menu/items/${it.id}/availability`, {
        method: 'PATCH', json: { is_available: !it.is_available },
      })
      setItems(prev => prev.map(x => (x.id === it.id ? updated : x)))
    } catch (e) { setError((e as Error).message) }
  }

  if (!cats) return error ? <div className="p-5"><ErrorNote>{error}</ErrorNote></div> : <Spinner />

  return (
    <div className="mx-auto max-w-4xl px-5 py-6 lg:px-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[1.9rem] uppercase">Cardápio</h1>
          <p className="text-ink-2">Acabou algum item? Desligue “Tem hoje” — ele aparece como esgotado para o cliente.</p>
        </div>
        {isOwner && (
          <div className="flex gap-2">
            <Button onClick={() => setEditCat({ name: '', sort_order: cats.length, is_active: true })}>Nova categoria</Button>
            <Button variant="brand" disabled={!cats.length}
              onClick={() => setEditItem({ category_id: cats[0]?.id, name: '', price: '', option_groups: [], is_active: true, is_available: true, sort_order: 0 })}>
              Novo item
            </Button>
          </div>
        )}
      </div>

      {error && <div className="mb-4"><ErrorNote>{error}</ErrorNote></div>}
      {cats.length === 0 && <p className="rounded-2xl bg-surface p-6 text-ink-2">Comece criando uma categoria (ex.: Lanches, Bebidas).</p>}

      {cats.map(c => {
        const list = items.filter(i => i.category_id === c.id)
        return (
          <section key={c.id} className="mb-8">
            <div className="mb-2 flex items-center gap-3">
              <h2 className={`text-xl font-bold ${c.is_active ? '' : 'text-ink-3 line-through'}`}>{c.name}</h2>
              {isOwner && <button className="text-sm text-brand underline" onClick={() => setEditCat(c)}>editar</button>}
            </div>
            <ul className="divide-y divide-line rounded-2xl bg-surface">
              {list.map(it => (
                <li key={it.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
                  <div className="min-w-0 flex-1 py-1">
                    <p className={`font-bold ${it.is_active ? '' : 'text-ink-3'}`}>
                      {it.name} {!it.is_active && <span className="text-sm font-normal">(fora do cardápio)</span>}
                    </p>
                    <p className="tabular text-sm text-ink-2">
                      {money(it.price)}
                      {it.option_groups.length > 0 && `, ${it.option_groups.map(g => g.name).join(' / ')}`}
                    </p>
                  </div>
                  <Toggle checked={it.is_available} onChange={() => toggleAvailable(it)} label="Tem hoje" />
                  {isOwner && <Button variant="quiet" className="min-h-9" onClick={() => setEditItem(it)}>Editar</Button>}
                </li>
              ))}
              {list.length === 0 && <li className="px-4 py-4 text-sm text-ink-3">Nenhum item nesta categoria.</li>}
            </ul>
          </section>
        )
      })}

      {editCat && <CategoryEditor value={editCat} onClose={() => setEditCat(null)} onSaved={() => { setEditCat(null); load() }} />}
      {editItem && <ItemEditor value={editItem} cats={cats} onClose={() => setEditItem(null)} onSaved={() => { setEditItem(null); load() }} />}
    </div>
  )
}

function CategoryEditor({ value, onClose, onSaved }: { value: Partial<Category>; onClose: () => void; onSaved: () => void }) {
  const confirm = useConfirm()
  const [c, setC] = useState(value)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const save = async () => {
    setBusy(true); setError(null)
    try {
      const body = { name: c.name, description: c.description || null, sort_order: Number(c.sort_order ?? 0), is_active: c.is_active ?? true }
      await api(c.id ? `/api/admin/menu/categories/${c.id}` : '/api/admin/menu/categories', { method: c.id ? 'PUT' : 'POST', json: body })
      onSaved()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!await confirm({ title: `Remover a categoria "${c.name}"?`, message: 'Todos os itens dela também saem do cardápio.', action: 'Remover categoria' })) return
    setBusy(true); setError(null)
    try { await api(`/api/admin/menu/categories/${c.id}`, { method: 'DELETE' }); onSaved() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Sheet open onClose={onClose} title={c.id ? 'Editar categoria' : 'Nova categoria'}
      footer={<div className="flex gap-2">
        <Button variant="brand" busy={busy} onClick={save}>Salvar categoria</Button>
        {c.id && <Button variant="danger" className="ml-auto" onClick={remove}>Remover</Button>}
      </div>}>
      <div className="grid gap-4">
        <Field label="Nome"><Input value={c.name ?? ''} onChange={e => setC({ ...c, name: e.target.value })} /></Field>
        <Field label="Descrição (opcional)"><Input value={c.description ?? ''} onChange={e => setC({ ...c, description: e.target.value })} /></Field>
        <Field label="Posição no cardápio" hint="Menor aparece primeiro.">
          <Input type="number" value={c.sort_order ?? 0} onChange={e => setC({ ...c, sort_order: Number(e.target.value) })} />
        </Field>
        <Toggle checked={c.is_active ?? true} onChange={v => setC({ ...c, is_active: v })} label="Aparece no cardápio" />
        <ErrorNote>{error}</ErrorNote>
      </div>
    </Sheet>
  )
}

function ItemEditor({ value, cats, onClose, onSaved }:
  { value: Partial<AdminItem>; cats: Category[]; onClose: () => void; onSaved: () => void }) {
  const confirm = useConfirm()
  const [it, setIt] = useState<Partial<AdminItem>>({ ...value, option_groups: structuredClone(value.option_groups ?? []) })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const groups = it.option_groups ?? []
  const setGroups = (g: OptionGroup[]) => setIt({ ...it, option_groups: g })
  const patchGroup = (i: number, p: Partial<OptionGroup>) => setGroups(groups.map((g, k) => (k === i ? { ...g, ...p } : g)))

  const save = async () => {
    setBusy(true); setError(null)
    try {
      const body = {
        category_id: it.category_id, name: it.name, description: it.description || null,
        price: decimal(it.price), image_url: it.image_url || null,
        sort_order: Number(it.sort_order ?? 0), is_active: it.is_active ?? true, is_available: it.is_available ?? true,
        option_groups: groups.map(g => ({ ...g, options: g.options.map(o => ({ ...o, price: decimal(o.price) || '0' })) })),
      }
      await api(it.id ? `/api/admin/menu/items/${it.id}` : '/api/admin/menu/items', { method: it.id ? 'PUT' : 'POST', json: body })
      onSaved()
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }
  const remove = async () => {
    if (!await confirm({ title: `Remover "${it.name}" do cardápio?`, action: 'Remover item' })) return
    setBusy(true); setError(null)
    try { await api(`/api/admin/menu/items/${it.id}`, { method: 'DELETE' }); onSaved() }
    catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <Sheet open wide onClose={onClose} title={it.id ? 'Editar item' : 'Novo item'}
      footer={<div className="flex gap-2">
        <Button variant="brand" busy={busy} onClick={save}>Salvar item</Button>
        {it.id && <Button variant="danger" className="ml-auto" onClick={remove}>Remover</Button>}
      </div>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome" className="sm:col-span-2"><Input value={it.name ?? ''} onChange={e => setIt({ ...it, name: e.target.value })} /></Field>
        <Field label="Categoria">
          <Select value={it.category_id} onChange={e => setIt({ ...it, category_id: e.target.value })}>
            {cats.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Preço (R$)"><Input inputMode="decimal" value={it.price ?? ''} onChange={e => setIt({ ...it, price: e.target.value })} /></Field>
        <Field label="Descrição" className="sm:col-span-2">
          <Textarea rows={2} value={it.description ?? ''} onChange={e => setIt({ ...it, description: e.target.value })} />
        </Field>
        <Field label="Link da foto (opcional)" className="sm:col-span-2" hint="Cole o endereço de uma imagem já publicada (Instagram, Drive público, etc.).">
          <Input value={it.image_url ?? ''} onChange={e => setIt({ ...it, image_url: e.target.value })} />
        </Field>
        <Field label="Posição na categoria"><Input type="number" value={it.sort_order ?? 0} onChange={e => setIt({ ...it, sort_order: Number(e.target.value) })} /></Field>
        <div className="grid">
          <Toggle checked={it.is_active ?? true} onChange={v => setIt({ ...it, is_active: v })} label="Aparece no cardápio" />
          <Toggle checked={it.is_available ?? true} onChange={v => setIt({ ...it, is_available: v })} label="Tem hoje" />
        </div>
      </div>

      <h3 className="mt-8 text-lg font-bold">Escolhas do cliente</h3>
      <p className="text-sm text-ink-2">Ex.: “Ponto da carne” (escolha 1, obrigatório) ou “Adicionais” (até 3, opcional).</p>

      {groups.map((g, gi) => (
        <fieldset key={g.id} className="mt-4 rounded-2xl border border-line p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_6rem_6rem_auto] sm:items-end">
            <Field label="Nome do grupo"><Input value={g.name} onChange={e => patchGroup(gi, { name: e.target.value })} /></Field>
            <Field label="Mínimo"><Input type="number" min={0} value={g.min} onChange={e => patchGroup(gi, { min: Number(e.target.value) })} /></Field>
            <Field label="Máximo"><Input type="number" min={1} value={g.max} onChange={e => patchGroup(gi, { max: Number(e.target.value) })} /></Field>
            <Button variant="quiet" onClick={() => setGroups(groups.filter((_, k) => k !== gi))}>Remover grupo</Button>
          </div>
          <p className="mt-1 text-xs text-ink-3">Mínimo 0 = opcional. Mínimo 1 e máximo 1 = escolha obrigatória de uma opção.</p>
          <div className="mt-3 grid gap-2">
            {g.options.map((o, oi) => (
              <div key={o.id} className="flex gap-2">
                <Input aria-label="Opção" placeholder="Opção" value={o.name}
                  onChange={e => patchGroup(gi, { options: g.options.map((x, k) => (k === oi ? { ...x, name: e.target.value } : x)) })} />
                <Input aria-label="Preço adicional" placeholder="+ R$" inputMode="decimal" className="max-w-28" value={o.price}
                  onChange={e => patchGroup(gi, { options: g.options.map((x, k) => (k === oi ? { ...x, price: e.target.value } : x)) })} />
                <button className="grid size-11 shrink-0 place-items-center rounded-xl text-xl text-ink-2 hover:bg-surface-2" aria-label="Remover opção"
                  onClick={() => patchGroup(gi, { options: g.options.filter((_, k) => k !== oi) })}>×</button>
              </div>
            ))}
            <button className="justify-self-start text-sm font-bold text-brand"
              onClick={() => patchGroup(gi, { options: [...g.options, { id: uid(), name: '', price: '0' }] })}>Adicionar opção</button>
          </div>
        </fieldset>
      ))}
      <Button className="mt-4" onClick={() => setGroups([...groups, { id: uid(), name: '', min: 0, max: 1, options: [{ id: uid(), name: '', price: '0' }] }])}>
        Adicionar grupo de escolhas
      </Button>
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
    </Sheet>
  )
}
