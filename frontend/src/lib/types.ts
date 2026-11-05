// Espelho dos schemas do backend. Valores monetários chegam como string ("24.90")
// porque o backend usa Decimal — converter só na hora de exibir/somar (lib/format.ts).

export type Money = string

export type OrderStatus =
  | 'awaiting_payment' | 'received' | 'accepted' | 'preparing'
  | 'ready' | 'out_for_delivery' | 'completed' | 'cancelled'
export type Fulfillment = 'delivery' | 'pickup'
export type PaymentMethod = 'cash' | 'card_on_delivery' | 'pix_on_delivery' | 'pix_online'
export type PaymentStatus = 'pending' | 'paid' | 'refunded' | 'failed'
export type Role = 'owner' | 'attendant'

export interface MenuOption { id: string; name: string; price: Money }
export interface OptionGroup { id: string; name: string; min: number; max: number; options: MenuOption[] }

export interface PublicItem {
  id: string; name: string; description: string | null; price: Money
  image_url: string | null; is_available: boolean; option_groups: OptionGroup[]
}
export interface PublicCategory { id: string; name: string; description: string | null; items: PublicItem[] }

export type OpeningHours = Record<string, [string, string][]>

export interface PublicStore {
  name: string; tagline: string | null; phone: string | null; whatsapp: string | null
  address: string | null; logo_url: string | null; is_open_now: boolean; closed_message: string | null
  opening_hours: OpeningHours; min_order_value: Money; prep_time_minutes: number
  accepts_delivery: boolean; accepts_pickup: boolean; payment_methods: PaymentMethod[]
}
export interface Zone { id: string; name: string; fee: Money; extra_minutes: number }

export interface CartLineQuote {
  menu_item_id: string; name: string; quantity: number; unit_price: Money
  options: { group: string; name: string; price: Money }[]; notes: string | null; line_total: Money
}
export interface Quote {
  lines: CartLineQuote[]; subtotal: Money; delivery_fee: Money; discount: Money; total: Money
  estimated_minutes: number; min_order_value: Money; below_minimum: boolean
  /** Cupom aceito, já normalizado; ou o motivo da recusa (a cotação não falha por cupom). */
  coupon_code: string | null; coupon_error: string | null
}

export interface OrderItem {
  name: string; quantity: number; unit_price: Money
  options: { group: string; name: string; price: Money }[]; notes: string | null; line_total: Money
}

export interface PublicOrder {
  code: number; tracking_token: string; status: OrderStatus; fulfillment: Fulfillment
  customer_name: string; zone_name: string | null; address_line: string | null
  items: OrderItem[]; subtotal: Money; delivery_fee: Money; discount: Money; coupon_code: string | null; total: Money
  payment_method: PaymentMethod; payment_status: PaymentStatus; change_for: Money | null
  estimated_minutes: number; created_at: string; cancel_reason: string | null
  timeline: { status: OrderStatus; at: string }[]
  pix: { qr_code: string; qr_code_base64: string | null; expires_at: string; amount: Money; status: string } | null
  store_whatsapp: string | null
}

export interface AdminOrder {
  id: string; code: number; tracking_token: string; version: number; status: OrderStatus
  fulfillment: Fulfillment; customer_id: string | null; customer_name: string; customer_phone: string
  customer_orders_count: number | null; zone_name: string | null
  address_street: string | null; address_number: string | null
  address_complement: string | null; address_reference: string | null; notes: string | null
  items: OrderItem[]; subtotal: Money; delivery_fee: Money; discount: Money; coupon_code: string | null; total: Money
  payment_method: PaymentMethod; payment_status: PaymentStatus; change_for: Money | null
  estimated_minutes: number; cancel_reason: string | null; created_at: string
  received_at: string | null; accepted_at: string | null; ready_at: string | null
  dispatched_at: string | null; completed_at: string | null; cancelled_at: string | null
}

export interface User { id: string; name: string; email: string; role: Role; is_active: boolean }

export interface Category { id: string; name: string; description: string | null; sort_order: number; is_active: boolean }
export interface AdminItem {
  id: string; category_id: string; name: string; description: string | null; price: Money
  image_url: string | null; sort_order: number; is_active: boolean; is_available: boolean
  option_groups: OptionGroup[]
}
export interface AdminZone extends Zone { is_active: boolean; sort_order: number }

export interface StoreSettings {
  name: string; tagline: string | null; phone: string | null; whatsapp: string | null
  address: string | null; logo_url: string | null; is_open: boolean; opening_hours: OpeningHours
  closed_message: string | null; min_order_value: Money; prep_time_minutes: number
  accepts_delivery: boolean; accepts_pickup: boolean; accepts_cash: boolean
  accepts_card_on_delivery: boolean; accepts_pix_on_delivery: boolean; accepts_pix_online: boolean
}

export interface Bucket { key: string; orders: number; total: Money }
export interface Summary {
  completed_orders: number; revenue: Money; delivery_fees: Money; discounts: Money; average_ticket: Money
  cancelled_orders: number; cancelled_value: Money; by_payment: Bucket[]; by_fulfillment: Bucket[]
  by_day: Bucket[]; top_items: { name: string; quantity: number; total: Money }[]
  avg_minutes_to_complete: number | null
}

export type CouponKind = 'percent' | 'fixed'
export interface Coupon {
  id: string; version: number; code: string; kind: CouponKind; value: Money; min_order_value: Money
  max_uses: number | null; max_uses_per_customer: number | null
  /** 'YYYY-MM-DD', dias da loja, inclusivos */
  valid_from: string | null; valid_until: string | null
  is_active: boolean; created_at: string
  /** pedidos não cancelados que usaram o cupom */
  uses: number
}
