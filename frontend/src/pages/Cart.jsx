// Cart — quantity updates, remove, coupon apply, totals.
// Totals use the same rules as backend/utils/pricing.js.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, Tag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatPKR, storeSettings } from '../data/products';

export default function Cart() {
  const { cart, getProduct, getVariant, updateQty, removeFromCart, totals, coupon, applyCoupon, removeCoupon, toast } = useStore();
  const [code, setCode] = useState('');

  const onApply = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    const res = await applyCoupon(code);
    toast(res.message);
    if (res.ok) setCode('');
  };

  if (cart.length === 0) {
    return (
      <div className="max-w-site mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">Your cart is empty</h1>
        <p className="text-muted mt-2">Add something you love — new arrivals are waiting.</p>
        <Link to="/shop" className="btn-primary mt-6">Start shopping</Link>
      </div>
    );
  }

  return (
    <div className="max-w-site mx-auto px-4 py-10">
      <h1 className="text-3xl font-semibold">Shopping cart</h1>
      <p className="text-muted text-sm mt-1">{cart.reduce((s, l) => s + l.qty, 0)} item(s)</p>
      <div className="grid lg:grid-cols-[1fr_360px] gap-10 mt-8">
        <div className="space-y-4">
          {cart.map((line) => {
            const p = getProduct(line.productId);
            const v = getVariant(p, line.variantId);
            if (!p || !v) return null;
            return (
              <div key={line.variantId} className="flex gap-4 border border-line rounded p-4">
                <Link to={`/product/${p.id}`}><img src={p.images[0]} alt={p.name} className="w-20 h-24 object-cover bg-surface2 rounded" /></Link>
                <div className="flex-1">
                  <Link to={`/product/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>
                  <p className="text-sm text-muted mt-0.5">Size {v.size} · Colour {v.colour} · {v.sku}</p>
                  <p className="text-sm text-muted">Unit price {formatPKR(v.price)}</p>
                  <div className="flex items-center gap-3 mt-3">
                    <div className="flex items-center border border-line rounded-sm">
                      <button onClick={() => updateQty(line.variantId, line.qty - 1)} aria-label="Decrease quantity" className="px-2.5 h-9 hover:text-accent"><Minus size={15} /></button>
                      <span className="w-7 text-center text-sm font-medium">{line.qty}</span>
                      <button onClick={() => updateQty(line.variantId, Math.min(v.stock, line.qty + 1))} aria-label="Increase quantity" className="px-2.5 h-9 hover:text-accent"><Plus size={15} /></button>
                    </div>
                    <button onClick={() => { removeFromCart(line.variantId); toast('Removed from cart.'); }} className="text-sm text-muted hover:text-error flex items-center gap-1"><Trash2 size={15} /> Remove</button>
                  </div>
                </div>
                <p className="font-semibold shrink-0">{formatPKR(v.price * line.qty)}</p>
              </div>
            );
          })}
        </div>
        <div className="border border-line rounded p-6 h-fit lg:sticky lg:top-32">
          <h2 className="font-semibold text-lg">Order summary</h2>
          <form onSubmit={onApply} className="flex gap-2 mt-4">
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Coupon code (try WELCOME10)" className="input flex-1" aria-label="Coupon code" />
            <button className="btn-secondary !px-4"><Tag size={16} /> Apply</button>
          </form>
          {coupon && (
            <p className="text-sm mt-2 text-accent font-medium">{coupon.code} applied. <button onClick={removeCoupon} className="underline text-muted">Remove</button></p>
          )}
          <dl className="space-y-2 text-sm mt-5">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd className="font-medium">{formatPKR(totals.subtotal)}</dd></div>
            {totals.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount</dt><dd className="font-medium text-accent">−{formatPKR(totals.discount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd className="font-medium">{totals.delivery === 0 ? 'Free' : formatPKR(totals.delivery)}</dd></div>
            {totals.delivery > 0 && <p className="text-xs text-muted">Add {formatPKR(storeSettings.freeDeliveryThreshold - (totals.subtotal - totals.discount))} more for free delivery.</p>}
            <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold">Total</dt><dd className="font-bold">{formatPKR(totals.total)}</dd></div>
          </dl>
          <Link to="/checkout" className="btn-primary w-full mt-6">Proceed to checkout</Link>
          <Link to="/shop" className="btn-ghost w-full justify-center mt-3">Continue shopping</Link>
        </div>
      </div>
    </div>
  );
}
