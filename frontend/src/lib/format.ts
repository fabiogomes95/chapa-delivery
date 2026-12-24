// Textos de dinheiro, hora, telefone e situação do pedido.
import type { OrderStatus, PaymentMethod } from './types'

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (v: string | number | null | undefined) => brl.format(Number(v ?? 0))

/** Soma em centavos para não acumular erro de ponto flutuante. */
export const cents = (v: string | number) => Math.round(Number(v) * 100)
/** Valor digitado ("50", "50,00", "1.250,00" ou "50.00") no formato que o servidor aceita. */
export const decimal = (typed: string | number | null | undefined) => {
  const v = String(typed ?? '').trim()
  return v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v
}
export const fromCents = (c: number) => (c / 100).toFixed(2)

export const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

export const minutesSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000))

export const phone = (digits: string) =>
  digits.length === 11 ? `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`
  : digits.length === 10 ? `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`
  : digits

/** Rótulos para o CLIENTE (tela de acompanhamento). */
export const customerStatus: Record<OrderStatus, string> = {
  awaiting_payment: 'Aguardando o Pix',
  received: 'Pedido enviado',
  accepted: 'Pedido aceito',
  preparing: 'Em preparo',
  ready: 'Pronto',
  out_for_delivery: 'Saiu para entrega',
  completed: 'Entregue',
  cancelled: 'Cancelado',
}

/** Rótulos para a EQUIPE (painel). */
export const staffStatus: Record<OrderStatus, string> = {
  awaiting_payment: 'Aguardando Pix',
  received: 'Novos',
  accepted: 'Aceitos',
  preparing: 'Em preparo',
  ready: 'Prontos',
  out_for_delivery: 'Em rota',
  completed: 'Concluídos',
  cancelled: 'Cancelados',
}

/** Status de UM pedido, no singular (detalhe do pedido, histórico). */
export const staffStatusOne: Record<OrderStatus, string> = {
  awaiting_payment: 'Aguardando Pix',
  received: 'Novo',
  accepted: 'Aceito',
  preparing: 'Em preparo',
  ready: 'Pronto',
  out_for_delivery: 'Em rota',
  completed: 'Concluído',
  cancelled: 'Cancelado',
}

export const paymentLabel: Record<PaymentMethod, string> = {
  pix_online: 'Pix agora',
  pix_on_delivery: 'Pix na entrega',
  card_on_delivery: 'Cartão na entrega',
  cash: 'Dinheiro',
}

export const weekdays = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo']
