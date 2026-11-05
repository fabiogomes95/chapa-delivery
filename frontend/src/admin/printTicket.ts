// Comanda para impressora térmica de 80mm: abre uma janela só com o cupom
// e chama a impressão. Funciona com qualquer impressora instalada no sistema.

import { money, paymentLabel, phone, time } from '../lib/format'
import type { AdminOrder } from '../lib/types'

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export function printTicket(o: AdminOrder, storeName: string) {
  const items = o.items.map(i => `
    <tr><td class="q">${i.quantity}x</td><td>${esc(i.name)}
      ${i.options.length ? `<div class="s">${i.options.map(x => esc(x.name)).join(', ')}</div>` : ''}
      ${i.notes ? `<div class="s">» ${esc(i.notes)}</div>` : ''}</td>
      <td class="r">${money(i.line_total)}</td></tr>`).join('')

  const addr = o.fulfillment === 'delivery'
    ? `<p><b>ENTREGA</b> ${esc(o.zone_name ?? '')}<br>${esc(o.address_street ?? '')}, ${esc(o.address_number ?? '')}
       ${o.address_complement ? `<br>${esc(o.address_complement)}` : ''}
       ${o.address_reference ? `<br>Ref.: ${esc(o.address_reference)}` : ''}</p>`
    : '<p><b>RETIRADA NO LOCAL</b></p>'

  const html = `<!doctype html><html><head><meta charset="utf-8"><title>#${o.code}</title><style>
    @page { size: 80mm auto; margin: 3mm }
    body { font: 13px/1.35 monospace; width: 74mm; margin: 0; color: #000 }
    h1 { font-size: 26px; margin: 0 } h2 { font-size: 14px; margin: 0 0 4px }
    table { width: 100%; border-collapse: collapse } td { vertical-align: top; padding: 2px 0 }
    .q { width: 8mm; font-weight: bold } .r { text-align: right; white-space: nowrap } .s { font-size: 12px }
    hr { border: 0; border-top: 1px dashed #000; margin: 6px 0 } p { margin: 4px 0 }
  </style></head><body>
    <h2>${esc(storeName)}</h2>
    <h1>#${o.code}</h1>
    <p>${new Date(o.created_at).toLocaleDateString('pt-BR')} ${time(o.created_at)}</p>
    <hr><p><b>${esc(o.customer_name)}</b><br>${phone(o.customer_phone)}</p>${addr}
    <hr><table>${items}</table><hr>
    <table>
      <tr><td>Itens</td><td class="r">${money(o.subtotal)}</td></tr>
      ${o.fulfillment === 'delivery' ? `<tr><td>Entrega</td><td class="r">${money(o.delivery_fee)}</td></tr>` : ''}
      ${Number(o.discount) > 0 ? `<tr><td>Desconto${o.coupon_code ? ` (${esc(o.coupon_code)})` : ''}</td><td class="r">-${money(o.discount)}</td></tr>` : ''}
      <tr><td><b>TOTAL</b></td><td class="r"><b>${money(o.total)}</b></td></tr>
    </table>
    <p><b>${paymentLabel[o.payment_method]}</b> ${o.payment_status === 'paid' ? '(PAGO)' : '(COBRAR)'}
      ${o.change_for ? `<br>Troco para ${money(o.change_for)} = ${money(Number(o.change_for) - Number(o.total))}` : ''}</p>
    ${o.notes ? `<hr><p>Obs.: ${esc(o.notes)}</p>` : ''}
    <script>window.onload = () => { window.print(); setTimeout(() => window.close(), 300) }</script>
  </body></html>`

  const w = window.open('', '_blank', 'width=380,height=640')
  if (!w) { alert('O navegador bloqueou a janela de impressão. Permita pop-ups para este site.'); return }
  w.document.write(html)
  w.document.close()
}
