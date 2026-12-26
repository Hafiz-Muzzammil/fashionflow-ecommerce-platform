// Checkout — validated form, COD / mock online payment, order confirmation
// with the server-generated order number. Phase 3: placeOrder() is async
// and POSTs to /api/orders with an idempotency key; the backend recomputes
// all totals and deducts stock in one transaction. A saved address can be
// picked to pre-fill the form. In API mode login is required to check out.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatPKR } from '../data/products';

export default function Checkout() {
  const { cart, getProduct, getVariant, totals, coupon, placeOrder, user, toast, apiMode, addresses } = useStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: user?.name || '', phone: user?.phone || '', address: '', city: 'Lahore', postalCode: '', paymentMethod: 'COD', addressId: '' });
  const [errors, setErrors] = useState({});
  const [placed, setPlaced] = useState(null);
  const [placing, setPlacing] = useState(false);
  // Mock-gateway verification (TEST MODE only — no real money, no real
  // gateway). Online payments are "verified" by a simulated 2s check
  // before the order is placed; COD skips this step entirely.
  const [verifying, setVerifying] = useState(false);
  const [verified, setVerified] = useState(false);

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); };

  const useSavedAddress = (id) => {
    const a = addresses.find((x) => String(x.id) === String(id));
    if (!a) return set('addressId', '');
    setForm((f) => ({
      ...f, addressId: a.id, name: a.fullName, phone: a.phone,
      address: `${a.addressLine1}${a.addressLine2 ? `, ${a.addressLine2}` : ''}`,
      city: a.city, postalCode: a.postalCode || '',
    }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (form.name.trim().length < 3) errs.name = 'Full name is required.';
    if (!/^03\d{9}$/.test(form.phone.replace(/[\s-]/g, ''))) errs.phone = 'Enter a valid Pakistani mobile, e.g. 03001234567.';
    if (form.address.trim().length < 8) errs.address = 'Full delivery address is required.';
    if (!form.city.trim()) errs.city = 'City is required.';
    setErrors(errs);
    if (Object.keys(errs).length) return toast('Please fix the highlighted fields.');
    // Simulated mock-gateway verification for online payments.
    if (form.paymentMethod === 'Online' && !verified) {
      setVerifying(true);
      await new Promise((r) => setTimeout(r, 2000));
      setVerifying(false);
      setVerified(true);
      toast('Mock payment verified (test mode — no real money moved).');
    }
    setPlacing(true);
    const res = await placeOrder(form);
    setPlacing(false);
    if (res.error) return toast(res.error);
    if (!res.order) return toast('Your cart is empty.');
    setPlaced(res.order);
  };

  if (placed) {
    return (
      <div className="max-w-site mx-auto px-4 py-16 text-center">
        <CheckCircle2 size={56} className="text-success mx-auto" />
        <h1 className="text-3xl font-semibold mt-4">Order placed — thank you!</h1>
        <p className="text-muted mt-2">Your order number is <span className="font-semibold text-ink">{placed.number}</span>.</p>
        <p className="text-muted mt-1">Total {formatPKR(placed.total)} · {placed.payment === 'COD' ? 'Pay in cash when it arrives.' : 'Paid online — mock sandbox verified (TEST MODE, no real money moved).'}</p>
        <p className="text-muted mt-1">We will call you to confirm before dispatch.</p>
        <div className="flex gap-3 justify-center mt-8">
          <Link to="/account" className="btn-primary">Track my order</Link>
          <Link to="/shop" className="btn-secondary">Continue shopping</Link>
        </div>
      </div>
    );
  }

  if (apiMode && !user) {
    return (
      <div className="max-w-site mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">Log in to check out</h1>
        <p className="text-muted mt-2">Orders are placed against your account, so stock and totals are checked for you on the server. Your account cart will load after you log in.</p>
        <Link to="/login" className="btn-primary mt-6">Log in</Link>
        <p className="text-sm text-muted mt-4">New here? <Link to="/register" className="text-accent font-medium">Create an account</Link></p>
      </div>
    );
  }
  if (cart.length === 0) {
    return (
      <div className="max-w-site mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">Nothing to check out</h1>
        <p className="text-muted mt-2">Your cart is empty.</p>
        <Link to="/shop" className="btn-primary mt-6">Start shopping</Link>
      </div>
    );
  }

  return (
    <div className="max-w-site mx-auto px-4 py-10">
      <h1 className="text-3xl font-semibold">Checkout</h1>
      <form onSubmit={submit} className="grid lg:grid-cols-[1fr_360px] gap-10 mt-8">
        <div className="space-y-5">
          {addresses.length > 0 && (
            <section className="border border-line rounded p-6">
              <h2 className="font-semibold text-lg mb-4">Saved address</h2>
              <select value={form.addressId} onChange={(e) => useSavedAddress(e.target.value)} className="select w-full" aria-label="Use a saved address">
                <option value="">Type a new address below</option>
                {addresses.map((a) => (
                  <option key={a.id} value={a.id}>{a.fullName} — {a.addressLine1}, {a.city}{a.isDefault ? ' (default)' : ''}</option>
                ))}
              </select>
              <p className="text-sm text-muted mt-2">Or <Link to="/account" className="text-accent font-medium">manage your addresses</Link> in your account.</p>
            </section>
          )}
          <section className="border border-line rounded p-6">
            <h2 className="font-semibold text-lg mb-4">Delivery details</h2>
            <div className="grid sm:grid-cols-2 gap-4">
              <div><label className="label">Full name</label><input value={form.name} onChange={(e) => set('name', e.target.value)} className="input mt-1" placeholder="e.g. Ahmed Raza" />{errors.name && <p className="text-error text-xs mt-1">{errors.name}</p>}</div>
              <div><label className="label">Phone</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} className="input mt-1" placeholder="03001234567" />{errors.phone && <p className="text-error text-xs mt-1">{errors.phone}</p>}</div>
              <div className="sm:col-span-2"><label className="label">Address</label><input value={form.address} onChange={(e) => set('address', e.target.value)} className="input mt-1" placeholder="House, street, area" />{errors.address && <p className="text-error text-xs mt-1">{errors.address}</p>}</div>
              <div><label className="label">City</label><input value={form.city} onChange={(e) => set('city', e.target.value)} className="input mt-1" />{errors.city && <p className="text-error text-xs mt-1">{errors.city}</p>}</div>
              <div><label className="label">Postal code (optional)</label><input value={form.postalCode} onChange={(e) => set('postalCode', e.target.value)} className="input mt-1" placeholder="54660" /></div>
            </div>
          </section>
          <section className="border border-line rounded p-6">
            <h2 className="font-semibold text-lg mb-4">Payment method</h2>
            <label className="flex gap-3 border border-line rounded p-4 cursor-pointer has-[:checked]:border-accent">
              <input type="radio" name="pay" checked={form.paymentMethod === 'COD'} onChange={() => set('paymentMethod', 'COD')} className="accent-[#0F766E] mt-1" />
              <span><span className="font-medium block">Cash on Delivery</span><span className="text-sm text-muted">Pay in cash when your order arrives. No advance needed.</span></span>
            </label>
            <label className="flex gap-3 border border-line rounded p-4 cursor-pointer mt-3 has-[:checked]:border-accent">
              <input type="radio" name="pay" checked={form.paymentMethod === 'Online'} onChange={() => { set('paymentMethod', 'Online'); setVerified(false); }} className="accent-[#0F766E] mt-1" />
              <span><span className="font-medium block">Online payment (sandbox test mode)</span><span className="text-sm text-muted">Mock gateway for demonstration — no real money moves. A real gateway is verified server-side in production.</span></span>
            </label>
            {form.paymentMethod === 'Online' && (
              <div className="border border-accent/40 bg-surface rounded p-4 mt-3 text-sm">
                <p className="font-semibold text-accent">TEST MODE — no real money will be charged</p>
                <p className="text-muted mt-1">Use this test card when the mock gateway asks: <span className="font-medium text-ink">4242 4242 4242 4242</span> · Expiry <span className="font-medium text-ink">12/30</span> · CVC <span className="font-medium text-ink">123</span>. Any future expiry and any 3-digit CVC work in test mode.</p>
                {verifying && <p className="font-medium mt-2">Verifying payment with the mock gateway…</p>}
                {verified && !verifying && <p className="font-medium text-success mt-2">Payment verified (mock sandbox).</p>}
              </div>
            )}
          </section>
        </div>
        <div className="border border-line rounded p-6 h-fit lg:sticky lg:top-32">
          <h2 className="font-semibold text-lg">Your order</h2>
          <ul className="space-y-3 mt-4 text-sm">
            {cart.map((l) => {
              const p = getProduct(l.productId); const v = getVariant(p, l.variantId);
              return <li key={l.variantId} className="flex justify-between gap-2"><span>{p.name} · {v.size}/{v.colour} × {l.qty}</span><span className="font-medium shrink-0">{formatPKR(v.price * l.qty)}</span></li>;
            })}
          </ul>
          <dl className="space-y-2 text-sm mt-5 border-t border-line pt-4">
            <div className="flex justify-between"><dt className="text-muted">Subtotal</dt><dd>{formatPKR(totals.subtotal)}</dd></div>
            {totals.discount > 0 && <div className="flex justify-between"><dt className="text-muted">Discount ({coupon.code})</dt><dd className="text-accent">−{formatPKR(totals.discount)}</dd></div>}
            <div className="flex justify-between"><dt className="text-muted">Delivery</dt><dd>{totals.delivery === 0 ? 'Free' : formatPKR(totals.delivery)}</dd></div>
            <div className="flex justify-between border-t border-line pt-3 text-base"><dt className="font-semibold">Total</dt><dd className="font-bold">{formatPKR(totals.total)}</dd></div>
          </dl>
          <button type="submit" className="btn-primary w-full mt-6" disabled={placing || verifying}>{verifying ? 'Verifying payment… (test mode)' : placing ? 'Placing order…' : `Place order — ${formatPKR(totals.total)}`}</button>
          <button type="button" onClick={() => navigate('/cart')} className="btn-ghost w-full justify-center mt-3">Back to cart</button>
        </div>
      </form>
    </div>
  );
}
