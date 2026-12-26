// Customer account — orders (tracking timeline from OrderStatusHistory +
// cancel), wishlist, saved addresses (API CRUD, device-local in demo mode),
// profile editing and password change (POST /api/auth/change-password
// when the API is connected).
import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { Heart, MapPin, Pencil, Trash2 } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import InvoicePrint from '../components/Invoice.jsx';
import { useStore } from '../context/StoreContext';
import { formatPKR } from '../data/products';

const STATUS_STEPS = ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered'];
const EMPTY_ADDRESS = { fullName: '', phone: '', addressLine1: '', addressLine2: '', city: '', postalCode: '', province: '', isDefault: false };

export default function Account() {
  const {
    user, orders, fetchOrders, updateOrderStatus, wishlist, getProduct,
    updateProfile, changePassword, apiMode,
    addresses, fetchAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress,
    toast,
  } = useStore();
  const location = useLocation();
  const [tab, setTab] = useState(location.pathname.includes('wishlist') ? 'wishlist' : 'orders');
  const [name, setName] = useState(user?.name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [profileMsg, setProfileMsg] = useState('');
  const [addrForm, setAddrForm] = useState(EMPTY_ADDRESS);
  const [editingId, setEditingId] = useState(null);
  const [addrMsg, setAddrMsg] = useState('');
  const [cancelling, setCancelling] = useState(null);
  // One invoice is rendered (hidden on screen, print-only) at a time; the
  // button sets it, then window.print() opens the print dialog.
  const [printOrder, setPrintOrder] = useState(null);
  const printInvoice = (o) => {
    setPrintOrder(o);
    setTimeout(() => window.print(), 80);
  };

  useEffect(() => { if (apiMode) { fetchOrders(); fetchAddresses(); } }, [apiMode, fetchOrders, fetchAddresses]);

  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'Customer') return <Navigate to="/admin" replace />;

  // /orders/mine already returns only this customer's orders in API mode.
  const myOrders = apiMode ? orders : orders.filter((o) => o.customer === user.name);
  const wishProducts = wishlist.map((id) => getProduct(id)).filter(Boolean);

  const saveProfile = async (e) => {
    e.preventDefault();
    setProfileMsg('');
    if (name.trim().length < 3) return setProfileMsg('Name must be at least 3 characters.');
    if (phone && !/^03\d{9}$/.test(phone.replace(/[\s-]/g, ''))) return setProfileMsg('Enter a valid Pakistani mobile, e.g. 03001234567.');
    const res = await updateProfile({ name: name.trim(), phone: phone.replace(/[\s-]/g, '') });
    setProfileMsg(res.message);
    if (res.ok) toast('Profile updated.');
  };

  const doChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg('');
    if (pw.next.length < 8) return setPwMsg('New password must be at least 8 characters.');
    if (pw.next !== pw.confirm) return setPwMsg('New passwords do not match.');
    const res = await changePassword(pw.current, pw.next);
    setPwMsg(res.message);
    if (res.ok) setPw({ current: '', next: '', confirm: '' });
  };

  const saveAddress = async (e) => {
    e.preventDefault();
    setAddrMsg('');
    if (addrForm.fullName.trim().length < 3) return setAddrMsg('Full name is required.');
    if (!/^03\d{9}$/.test(addrForm.phone.replace(/[\s-]/g, ''))) return setAddrMsg('Enter a valid Pakistani mobile, e.g. 03001234567.');
    if (addrForm.addressLine1.trim().length < 5) return setAddrMsg('Full delivery address is required.');
    if (addrForm.city.trim().length < 2) return setAddrMsg('City is required.');
    const payload = { ...addrForm, phone: addrForm.phone.replace(/[\s-]/g, '') };
    const res = editingId ? await updateAddress(editingId, payload) : await addAddress(payload);
    setAddrMsg(res.message);
    if (res.ok) { setAddrForm(EMPTY_ADDRESS); setEditingId(null); }
  };

  const startEdit = (a) => {
    setEditingId(a.id);
    setAddrForm({ ...a });
    setAddrMsg('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelOrder = async (orderId) => {
    setCancelling(orderId);
    await updateOrderStatus(orderId, 'Cancelled');
    setCancelling(null);
  };

  return (
    <div className="max-w-site mx-auto px-4 py-10">
      <h1 className="text-3xl font-semibold">My account</h1>
      <p className="text-muted text-sm mt-1">{user.name} · {user.email}</p>
      <div className="flex gap-2 mt-6 flex-wrap">
        {[['orders', 'My orders'], ['wishlist', 'Wishlist'], ['addresses', 'My addresses'], ['profile', 'Profile & password']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`px-5 h-10 rounded-sm text-sm font-medium border ${tab === k ? 'bg-ink text-white border-ink' : 'bg-white border-line hover:border-ink'}`}>{l}</button>
        ))}
      </div>

      {tab === 'orders' && (
        <div className="space-y-4 mt-8">
          {myOrders.length === 0 && <p className="text-muted">You have no orders yet. <Link to="/shop" className="text-accent font-medium">Start shopping</Link></p>}
          {myOrders.map((o) => {
            const step = STATUS_STEPS.indexOf(o.status);
            // The API only allows cancelling Pending/Confirmed orders.
            const cancellable = ['Pending', 'Confirmed'].includes(o.status);
            return (
              <div key={o.id} className="border border-line rounded p-5">
                <div className="flex flex-wrap justify-between gap-2">
                  <div><p className="font-semibold">{o.number}</p><p className="text-sm text-muted">{o.date} · {o.city} · {o.payment} ({o.paymentStatus})</p></div>
                  <p className="font-bold">{formatPKR(o.total)}</p>
                </div>
                <div className="flex gap-1 mt-4">
                  {STATUS_STEPS.map((s, i) => (
                    <div key={s} className={`flex-1 h-1.5 rounded-full ${o.status === 'Cancelled' ? 'bg-error/30' : i <= step ? 'bg-accent' : 'bg-line'}`} title={s} />
                  ))}
                </div>
                <p className="text-sm mt-2">Status: <span className="font-medium">{o.status}</span>{o.status === 'Cancelled' && ' — stock was restored.'}</p>
                <ul className="text-sm text-muted mt-2 space-y-1">{(o.items || []).map((it, i) => <li key={i}>{it.name} · {it.size}/{it.colour} × {it.qty} — {formatPKR(it.price * it.qty)}</li>)}</ul>
                {o.history?.length > 0 && (
                  <div className="mt-4 border-t border-line pt-3">
                    <p className="label mb-2">Tracking history</p>
                    <ul className="space-y-1.5">
                      {o.history.map((h, i) => (
                        <li key={i} className="text-sm flex flex-wrap gap-x-2">
                          <span className="font-medium">{h.status}</span>
                          <span className="text-muted">{h.date}</span>
                          {h.by && <span className="text-muted">by {h.by}</span>}
                          {h.notes && <span className="text-muted">— {h.notes}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {cancellable && (
                  <button onClick={() => cancelOrder(o.id)} disabled={cancelling === o.id} className="btn-ghost mt-3 !text-error disabled:opacity-50">
                    {cancelling === o.id ? 'Cancelling…' : 'Cancel this order'}
                  </button>
                )}
                <button onClick={() => printInvoice(o)} className="btn-ghost mt-3 ml-4">Print invoice</button>
                {o.refundAmount > 0 && (
                  <p className="text-sm text-error mt-2">Refunded: {formatPKR(o.refundAmount)} ({o.paymentStatus})</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {tab === 'wishlist' && (
        <div className="mt-8">
          {wishProducts.length === 0 ? <p className="text-muted flex items-center gap-2"><Heart size={16} /> Nothing saved yet. Tap the heart on any product to save it here.</p>
            : <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-8">{wishProducts.map((p) => <ProductCard key={p.id} product={p} />)}</div>}
        </div>
      )}

      {tab === 'addresses' && (
        <div className="mt-8 grid lg:grid-cols-2 gap-6 items-start">
          <form onSubmit={saveAddress} className="border border-line rounded p-6 space-y-4">
            <h2 className="font-semibold text-lg">{editingId ? 'Edit address' : 'Add a delivery address'}</h2>
            <div><label className="label">Full name</label><input value={addrForm.fullName} onChange={(e) => setAddrForm({ ...addrForm, fullName: e.target.value })} className="input mt-1" placeholder="e.g. Ahmed Raza" /></div>
            <div><label className="label">Phone</label><input value={addrForm.phone} onChange={(e) => setAddrForm({ ...addrForm, phone: e.target.value })} className="input mt-1" placeholder="03001234567" /></div>
            <div><label className="label">Address line 1</label><input value={addrForm.addressLine1} onChange={(e) => setAddrForm({ ...addrForm, addressLine1: e.target.value })} className="input mt-1" placeholder="House, street, area" /></div>
            <div><label className="label">Address line 2 (optional)</label><input value={addrForm.addressLine2} onChange={(e) => setAddrForm({ ...addrForm, addressLine2: e.target.value })} className="input mt-1" placeholder="Block, flat, nearby landmark" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div><label className="label">City</label><input value={addrForm.city} onChange={(e) => setAddrForm({ ...addrForm, city: e.target.value })} className="input mt-1" placeholder="Lahore" /></div>
              <div><label className="label">Postal code</label><input value={addrForm.postalCode} onChange={(e) => setAddrForm({ ...addrForm, postalCode: e.target.value })} className="input mt-1" placeholder="54660" /></div>
            </div>
            <div><label className="label">Province (optional)</label><input value={addrForm.province} onChange={(e) => setAddrForm({ ...addrForm, province: e.target.value })} className="input mt-1" placeholder="Punjab" /></div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={addrForm.isDefault} onChange={(e) => setAddrForm({ ...addrForm, isDefault: e.target.checked })} className="accent-[#0F766E]" /> Make this my default address</label>
            {addrMsg && <p className="text-sm text-error">{addrMsg}</p>}
            <div className="flex gap-2">
              <button className="btn-primary">{editingId ? 'Save changes' : 'Add address'}</button>
              {editingId && <button type="button" onClick={() => { setEditingId(null); setAddrForm(EMPTY_ADDRESS); setAddrMsg(''); }} className="btn-secondary">Cancel edit</button>}
            </div>
          </form>
          <div className="space-y-4">
            {addresses.length === 0 && <p className="text-muted">No saved addresses yet. Add one to check out faster.</p>}
            {addresses.map((a) => (
              <div key={a.id} className="border border-line rounded p-5">
                <p className="font-medium flex items-center gap-2"><MapPin size={16} className="text-accent" /> {a.fullName}{a.isDefault && <span className="text-xs bg-surface border border-line rounded-sm px-2 py-0.5 text-muted">Default</span>}</p>
                <p className="text-sm text-muted mt-1">{a.addressLine1}{a.addressLine2 ? `, ${a.addressLine2}` : ''} · {a.city}{a.postalCode ? ` ${a.postalCode}` : ''}{a.province ? `, ${a.province}` : ''}</p>
                <p className="text-sm text-muted">{a.phone}</p>
                <div className="flex gap-3 mt-3">
                  <button onClick={() => startEdit(a)} className="text-sm font-medium flex items-center gap-1 hover:text-accent"><Pencil size={14} /> Edit</button>
                  {!a.isDefault && <button onClick={async () => { const r = await setDefaultAddress(a.id); toast(r.message); }} className="text-sm font-medium hover:text-accent">Set as default</button>}
                  <button onClick={async () => { const r = await deleteAddress(a.id); toast(r.message); }} className="text-sm font-medium text-muted hover:text-error flex items-center gap-1"><Trash2 size={14} /> Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid md:grid-cols-2 gap-6 mt-8">
          <form onSubmit={saveProfile} className="border border-line rounded p-6 space-y-4">
            <h2 className="font-semibold text-lg">Profile</h2>
            <div><label className="label">Full name</label><input value={name} onChange={(e) => setName(e.target.value)} className="input mt-1" /></div>
            <div><label className="label">Phone</label><input value={phone} onChange={(e) => setPhone(e.target.value)} className="input mt-1" placeholder="03001234567" /></div>
            {profileMsg && <p className={`text-sm ${profileMsg.includes('updated') ? 'text-success' : 'text-error'}`}>{profileMsg}</p>}
            <button className="btn-primary">Save profile</button>
          </form>
          <form onSubmit={doChangePassword} className="border border-line rounded p-6 space-y-4">
            <h2 className="font-semibold text-lg">Change password</h2>
            <div><label className="label">Current password</label><input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} className="input mt-1" required /></div>
            <div><label className="label">New password (min 8 characters)</label><input type="password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} className="input mt-1" required /></div>
            <div><label className="label">Confirm new password</label><input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} className="input mt-1" required /></div>
            {pwMsg && <p className={`text-sm ${pwMsg.includes('success') ? 'text-success' : 'text-error'}`}>{pwMsg}</p>}
            <button className="btn-primary">Change password</button>
          </form>
        </div>
      )}
      {/* Print-only invoice (hidden on screen) for the selected order. */}
      <InvoicePrint
        order={printOrder}
        store={{ store_name: 'FashionFlow', store_address: 'Gulberg III, Lahore, Pakistan', store_email: 'hello@fashionflow.pk', store_phone: '+92 300 1234567' }}
      />
    </div>
  );
}
