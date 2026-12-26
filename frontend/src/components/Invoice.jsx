// Printable invoice — rendered hidden on screen, visible only when
// printing (see the @media print rules in index.css). The parent renders
// exactly one of these at a time and calls window.print().
// Props: order = normalised order { number, date, customer, phone, address,
//   items: [{name,size,colour,sku,price,qty,line}], subtotal, discount,
//   delivery, tax, total, coupon, payment, paymentStatus, refundAmount }
// and store = { store_name, store_address, store_email, store_phone }.
import { formatPKR } from '../data/products';

export default function InvoicePrint({ order, store }) {
  if (!order) return null;
  const s = store || {};
  return (
    <div id="print-invoice" className="hidden print:block bg-white text-black p-8">
      <div className="flex justify-between items-start border-b-2 border-black pb-4">
        <div>
          <p className="text-2xl font-bold">{s.store_name || 'FashionFlow'}</p>
          <p className="text-sm text-neutral-600 mt-1">{s.store_address || 'Gulberg III, Lahore, Pakistan'}</p>
          <p className="text-sm text-neutral-600">{s.store_email || 'hello@fashionflow.pk'}{s.store_phone ? ` · ${s.store_phone}` : ''}</p>
        </div>
        <div className="text-right">
          <p className="text-lg font-bold tracking-wide">TAX INVOICE</p>
          <p className="text-sm mt-1">Order: <span className="font-semibold">{order.number}</span></p>
          <p className="text-sm">Date: {order.date || ''}</p>
        </div>
      </div>

      <div className="flex justify-between gap-6 mt-5 text-sm">
        <div>
          <p className="font-semibold uppercase text-xs tracking-wide text-neutral-500">Bill to</p>
          <p className="font-medium mt-1">{order.customer}</p>
          <p className="text-neutral-600">{order.address}</p>
          {order.phone && <p className="text-neutral-600">{order.phone}</p>}
        </div>
        <div className="text-right">
          <p className="font-semibold uppercase text-xs tracking-wide text-neutral-500">Payment</p>
          <p className="mt-1">{order.payment} ({order.paymentStatus})</p>
          {order.coupon && <p className="text-neutral-600">Coupon: {order.coupon}</p>}
          <p className="mt-1">Status: <span className="font-medium">{order.status}</span></p>
        </div>
      </div>

      <table className="w-full text-sm mt-6 border-collapse">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-2 pr-2">Item</th>
            <th className="py-2 pr-2">Size / Colour</th>
            <th className="py-2 pr-2">SKU</th>
            <th className="py-2 pr-2 text-right">Qty</th>
            <th className="py-2 pr-2 text-right">Price</th>
            <th className="py-2 text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {(order.items || []).map((it, i) => (
            <tr key={i} className="border-b border-neutral-200">
              <td className="py-2 pr-2">{it.name}</td>
              <td className="py-2 pr-2">{it.size} / {it.colour}</td>
              <td className="py-2 pr-2">{it.sku || '—'}</td>
              <td className="py-2 pr-2 text-right">{it.qty}</td>
              <td className="py-2 pr-2 text-right">{formatPKR(it.price)}</td>
              <td className="py-2 text-right">{formatPKR(it.line ?? it.price * it.qty)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="ml-auto w-64 text-sm mt-4 space-y-1">
        <p className="flex justify-between"><span>Subtotal</span><span>{formatPKR(order.subtotal || 0)}</span></p>
        <p className="flex justify-between"><span>Discount</span><span>−{formatPKR(order.discount || 0)}</span></p>
        <p className="flex justify-between"><span>Delivery</span><span>{formatPKR(order.delivery || 0)}</span></p>
        {(order.tax || 0) > 0 && <p className="flex justify-between"><span>Tax</span><span>{formatPKR(order.tax)}</span></p>}
        <p className="flex justify-between font-bold text-base border-t border-black pt-2"><span>Total</span><span>{formatPKR(order.total)}</span></p>
        {(order.refundAmount || 0) > 0 && (
          <p className="flex justify-between text-red-700"><span>Refunded ({order.paymentStatus})</span><span>−{formatPKR(order.refundAmount)}</span></p>
        )}
      </div>

      <p className="text-xs text-neutral-500 mt-10">Thank you for shopping with {s.store_name || 'FashionFlow'}. Easy 7-day exchange on unused items with tags. This is a computer-generated invoice.</p>
    </div>
  );
}
