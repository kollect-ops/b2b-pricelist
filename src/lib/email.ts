import { escapeHtml as e } from './util';

export interface EmailOrder {
  id: string; createdAt: number; companyName: string; contactEmail: string | null; notes: string | null;
  currency: string; totalQuantity: number; totalAmountCents: number;
  items: { setName: string; category: string | null; language: string | null; tab: string; unitLabel: string; unitPriceCents: number; quantity: number; lineTotalCents: number }[];
}

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(cents / 100) + ` ${currency}`;

/** The order email. Every value from the customer or the sheet is HTML-escaped. */
export function orderEmail(o: EmailOrder): { subject: string; html: string; text: string } {
  const date = new Date(o.createdAt).toLocaleString('en-CA', { timeZone: 'America/Toronto', dateStyle: 'medium', timeStyle: 'short' });
  const subject = `New order ${o.id}: ${o.companyName.slice(0, 80)}`;
  const rows = o.items.map((i) => `<tr>
<td style="padding:6px;border-bottom:1px solid #eee">${e(i.setName)}<br><small style="color:#666">${e(i.tab)}</small></td>
<td style="padding:6px;border-bottom:1px solid #eee">${e(i.category ?? '')}</td>
<td style="padding:6px;border-bottom:1px solid #eee">${e(i.language ?? '')}</td>
<td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${e(money(i.unitPriceCents, o.currency))} / ${e(i.unitLabel)}</td>
<td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${i.quantity}</td>
<td style="padding:6px;border-bottom:1px solid #eee;text-align:right">${e(money(i.lineTotalCents, o.currency))}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111">
<h2 style="margin:0 0 8px">New wholesale order ${e(o.id)}</h2>
<p style="margin:0 0 4px"><b>Company / store:</b> ${e(o.companyName)}</p>
${o.contactEmail ? `<p style="margin:0 0 4px"><b>Signed-in email:</b> ${e(o.contactEmail)}</p>` : ''}
<p style="margin:0 0 4px"><b>Date:</b> ${e(date)}</p>
<p style="margin:0 0 12px"><b>Currency:</b> ${e(o.currency)}</p>
${o.notes ? `<p style="margin:0 0 12px"><b>Notes:</b> ${e(o.notes)}</p>` : ''}
<table style="border-collapse:collapse;width:100%">
<thead><tr style="background:#f4f4f4"><th style="padding:6px;text-align:left">Product</th><th style="padding:6px;text-align:left">Category</th><th style="padding:6px;text-align:left">Language</th><th style="padding:6px;text-align:right">Price</th><th style="padding:6px;text-align:right">Qty</th><th style="padding:6px;text-align:right">Total</th></tr></thead>
<tbody>${rows}</tbody>
<tfoot><tr><td colspan="4" style="padding:6px;text-align:right"><b>Total</b></td><td style="padding:6px;text-align:right"><b>${o.totalQuantity}</b></td><td style="padding:6px;text-align:right"><b>${e(money(o.totalAmountCents, o.currency))}</b></td></tr></tfoot>
</table>
<p style="color:#666;font-size:12px;margin-top:16px">Prices were computed by the order portal from the catalog at the time of the order.</p></div>`;
  const text = [
    `New wholesale order ${o.id}`, `Company / store: ${o.companyName}`, ...(o.contactEmail ? [`Signed-in email: ${o.contactEmail}`] : []),
    `Date: ${date}`, `Currency: ${o.currency}`, ...(o.notes ? [`Notes: ${o.notes}`] : []), '',
    ...o.items.map((i) => `${i.quantity} x ${i.setName} (${i.tab}) @ ${money(i.unitPriceCents, o.currency)} / ${i.unitLabel} = ${money(i.lineTotalCents, o.currency)}`),
    '', `Total: ${o.totalQuantity} items, ${money(o.totalAmountCents, o.currency)}`,
  ].join('\n');
  return { subject, html, text };
}
