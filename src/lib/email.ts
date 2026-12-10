import { currencySymbol } from '../../shared/pricing';
import { escapeHtml as e } from './util';

export interface EmailOrder {
  id: string; createdAt: number; companyName: string; contactEmail: string | null; notes: string | null;
  currency: string; totalQuantity: number; totalAmountCents: number;
  /** Lines with no price on the price list ("Ask"). They are not in totalAmountCents. */
  priceOnRequestItems: number;
  items: { setName: string; category: string | null; language: string | null; tab: string; upcBox: string | null; unitPriceCents: number; quantity: number; lineTotalCents: number; priceOnRequest: boolean }[];
}

const money = (cents: number, currency: string) => `${currencySymbol(currency)}${(cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
const td = 'padding: 12px; border-bottom: 1px solid #e2e8f0;';

/** The order email, same layout as the Replit one. Every customer- or sheet-supplied value is escaped. */
export function orderEmail(o: EmailOrder): { subject: string; html: string; text: string } {
  const total = money(o.totalAmountCents, o.currency);
  const ask = o.priceOnRequestItems;
  const askNote = ask ? `${ask} ${ask === 1 ? 'item has' : 'items have'} no price on the price list (marked "Price on request") and ${ask === 1 ? 'is' : 'are'} not in the total. Please confirm pricing with the customer.` : '';
  const date = new Date(o.createdAt).toLocaleDateString('en-US', { timeZone: 'America/Toronto' });
  const subject = `${o.companyName.slice(0, 100)} PO - ${total} ${o.currency}${ask ? ` + ${ask} price on request` : ''} (${o.id})`;
  const rows = o.items.map((i) => `
    <tr${i.priceOnRequest ? ' style="background: #fffbeb;"' : ''}>
      <td style="${td}">${e(i.setName)}${i.upcBox ? `<br/><span style="font-size:11px;color:#94a3b8;font-family:monospace">UPC: ${e(i.upcBox)}</span>` : ''}</td>
      <td style="${td}">${e(i.category ?? '')}</td>
      <td style="${td} text-align: center;">${e(i.language ?? '')}</td>
      <td style="${td} text-align: center;">${i.priceOnRequest ? 'Ask' : e(money(i.unitPriceCents, o.currency))}</td>
      <td style="${td} text-align: center;">${i.quantity}</td>
      <td style="${td} text-align: right; font-weight: bold;">${i.priceOnRequest ? '<span style="color: #b45309;">Price on request</span>' : e(money(i.lineTotalCents, o.currency))}</td>
    </tr>`).join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>New Order from KOLLECT</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; background: #f8fafc;">
  <div style="background: white; border-radius: 12px; padding: 32px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
    <div style="text-align: center; margin-bottom: 32px;">
      <h1 style="color: #1e40af; margin: 0;">KOLLECT Order</h1>
      <p style="color: #64748b; margin-top: 8px;">New wholesale order received from ${e(o.companyName)}</p>
    </div>
    <div style="background: #f1f5f9; border-radius: 8px; padding: 16px; margin-bottom: 24px;">
      <h3 style="margin: 0 0 8px 0; color: #334155;">Customer Information</h3>
      <p style="margin: 4px 0; color: #475569;"><strong>Name:</strong> ${e(o.companyName)}</p>
      ${o.contactEmail ? `<p style="margin: 4px 0; color: #475569;"><strong>Signed-in email:</strong> ${e(o.contactEmail)}</p>` : ''}
      <p style="margin: 4px 0; color: #475569;"><strong>Order Date:</strong> ${e(date)}</p>
      <p style="margin: 4px 0; color: #475569;"><strong>Order #:</strong> ${e(o.id)} &middot; <strong>Currency:</strong> ${e(o.currency)}</p>
      ${o.notes ? `<p style="margin: 4px 0; color: #475569;"><strong>Notes:</strong> ${e(o.notes)}</p>` : ''}
    </div>
    ${ask ? `<div style="background: #fffbeb; border: 1px solid #fcd34d; border-radius: 8px; padding: 16px; margin-bottom: 24px; color: #92400e;"><strong>Price on request:</strong> ${e(askNote)}</div>` : ''}
    <table style="width: 100%; border-collapse: collapse; margin-bottom: 24px;">
      <thead><tr style="background: #1e40af; color: white;">
        <th style="padding: 12px; text-align: left;">Product</th><th style="padding: 12px; text-align: left;">Category</th>
        <th style="padding: 12px; text-align: center;">Lang</th><th style="padding: 12px; text-align: center;">${e(currencySymbol(o.currency))}/Case</th>
        <th style="padding: 12px; text-align: center;">Cases</th><th style="padding: 12px; text-align: right;">Total</th>
      </tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr style="background: #f1f5f9;">
        <td colspan="4" style="padding: 16px; text-align: right; font-weight: bold; font-size: 18px;">Order Total:</td>
        <td style="padding: 16px; text-align: center; font-weight: bold; font-size: 18px;">${o.totalQuantity}</td>
        <td style="padding: 16px; text-align: right; font-weight: bold; font-size: 24px; color: #1e40af;">${e(total)} ${e(o.currency)}${ask ? `<div style="font-size: 13px; color: #b45309; font-weight: normal;">+ ${ask} price on request</div>` : ''}</td>
      </tr></tfoot>
    </table>
    <div style="text-align: center; color: #94a3b8; font-size: 14px; margin-top: 32px; padding-top: 24px; border-top: 1px solid #e2e8f0;">
      <p>This order was submitted through the KOLLECT Price Lists portal. Prices were set by the portal from the price list at the time of the order.</p>
    </div>
  </div>
</body></html>`;
  const text = [
    `KOLLECT Order ${o.id}`, `Name: ${o.companyName}`, ...(o.contactEmail ? [`Signed-in email: ${o.contactEmail}`] : []),
    `Order Date: ${date}`, `Currency: ${o.currency}`, ...(o.notes ? [`Notes: ${o.notes}`] : []), '',
    ...o.items.map((i) => `${i.quantity} x ${i.setName}${i.upcBox ? ` (UPC ${i.upcBox})` : ''} - ${i.category ?? ''} ${i.language ?? ''} @ ${i.priceOnRequest ? 'PRICE ON REQUEST' : `${money(i.unitPriceCents, o.currency)} = ${money(i.lineTotalCents, o.currency)}`}`),
    '', `Order Total: ${o.totalQuantity}, ${total} ${o.currency}${ask ? ` + ${ask} price on request` : ''}`, ...(ask ? ['', askNote] : []),
  ].join('\n');
  return { subject, html, text };
}
