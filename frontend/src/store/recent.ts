// Lembra o último pedido feito neste aparelho, para a vitrine mostrar
// "seu pedido está em andamento" e para o checkout pré-preencher os dados.

const ORDER_KEY = 'delivery_last_order'
const CUSTOMER_KEY = 'delivery_customer'

export interface SavedCustomer {
  name: string; phone: string; email: string
  zoneId: string; street: string; number: string; complement: string; reference: string
}

const read = <T,>(k: string): T | null => { try { return JSON.parse(localStorage.getItem(k) ?? 'null') } catch { return null } }
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { /* sem storage */ } }

export function rememberOrder(code: number, token: string) { write(ORDER_KEY, { code, token, at: Date.now() }) }
export function forgetOrder() { try { localStorage.removeItem(ORDER_KEY) } catch { /* */ } }

/** Só mostra se tiver menos de 6h — depois disso o pedido certamente já terminou. */
export function lastOrder(): { code: number; token: string } | null {
  const o = read<{ code: number; token: string; at: number }>(ORDER_KEY)
  return o && Date.now() - o.at < 6 * 3600_000 ? o : null
}

export const savedCustomer = () => read<SavedCustomer>(CUSTOMER_KEY)
export const saveCustomer = (c: SavedCustomer) => write(CUSTOMER_KEY, c)
