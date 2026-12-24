// Sacola do cliente — fica no localStorage para sobreviver a um recarregar
// ou a fechar o navegador sem querer. Guarda só ids, quantidade e um preço
// de EXIBIÇÃO; o preço que vale é o que o backend devolve em /cart/quote.

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { cents } from './format'
import type { PublicItem } from './types'

export interface CartLine {
  key: string            // item + opções + observação → mesma combinação soma quantidade
  itemId: string
  name: string
  optionIds: string[]
  optionNames: string[]
  notes: string
  quantity: number
  unitCents: number
  imageUrl?: string | null  // só exibição na sacola (opcional: sacolas salvas antes não têm)
}

interface CartCtx {
  lines: CartLine[]
  count: number
  totalCents: number
  add: (item: PublicItem, optionIds: string[], quantity: number, notes: string) => void
  setQty: (key: string, quantity: number) => void
  clear: () => void
}

const KEY = 'delivery_cart_v1'
const Ctx = createContext<CartCtx | null>(null)

function load(): CartLine[] {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? saved : []
  } catch { return [] }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(load)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(lines)) } catch { /* sem storage */ }
  }, [lines])

  const add = useCallback((item: PublicItem, optionIds: string[], quantity: number, notes: string) => {
    const opts = item.option_groups.flatMap(g => g.options).filter(o => optionIds.includes(o.id))
    const unitCents = cents(item.price) + opts.reduce((s, o) => s + cents(o.price), 0)
    const key = [item.id, [...optionIds].sort().join(','), notes.trim()].join('|')
    setLines(prev => {
      const found = prev.find(l => l.key === key)
      if (found) return prev.map(l => (l.key === key ? { ...l, quantity: Math.min(50, l.quantity + quantity) } : l))
      return [...prev, {
        key, itemId: item.id, name: item.name, optionIds, optionNames: opts.map(o => o.name),
        notes: notes.trim(), quantity, unitCents, imageUrl: item.image_url,
      }]
    })
  }, [])

  const setQty = useCallback((key: string, quantity: number) => {
    setLines(prev => (quantity <= 0 ? prev.filter(l => l.key !== key) : prev.map(l => (l.key === key ? { ...l, quantity } : l))))
  }, [])

  const clear = useCallback(() => setLines([]), [])

  const value = useMemo(() => ({
    lines,
    count: lines.reduce((s, l) => s + l.quantity, 0),
    totalCents: lines.reduce((s, l) => s + l.quantity * l.unitCents, 0),
    add, setQty, clear,
  }), [lines, add, setQty, clear])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCart(): CartCtx {
  const c = useContext(Ctx)
  if (!c) throw new Error('useCart fora do CartProvider')
  return c
}

export const toApiItems = (lines: CartLine[]) =>
  lines.map(l => ({ menu_item_id: l.itemId, quantity: l.quantity, option_ids: l.optionIds, notes: l.notes || null }))
