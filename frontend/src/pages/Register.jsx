// Registration — Phase 3. Real form calling POST /api/auth/register
// (via StoreContext.register) and auto-logging in on success.
// In demo mode (API not connected) it creates a device-local account and
// says so plainly, instead of pretending a server account was created.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../context/StoreContext';

export default function Register() {
  const { register, apiMode } = useStore();
  const navigate = useNavigate();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: '' })); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    const errs = {};
    if (form.fullName.trim().length < 3) errs.fullName = 'Full name is required (min 3 characters).';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) errs.email = 'Enter a valid email address.';
    if (!/^03\d{9}$/.test(form.phone.replace(/[\s-]/g, ''))) errs.phone = 'Enter a valid Pakistani mobile, e.g. 03001234567.';
    if (form.password.length < 8) errs.password = 'Password must be at least 8 characters.';
    if (form.password !== form.confirm) errs.confirm = 'Passwords do not match.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const res = await register({
      fullName: form.fullName.trim(),
      email: form.email.trim(),
      phone: form.phone.replace(/[\s-]/g, ''),
      password: form.password,
    });
    setBusy(false);
    if (!res.ok) return setError(res.message);
    navigate('/account');
  };

  return (
    <div className="max-w-site mx-auto px-4 py-14">
      <div className="max-w-md mx-auto border border-line rounded p-8">
        <h1 className="text-2xl font-semibold">Create an account</h1>
        <p className="text-muted text-sm mt-1">Shop faster, track orders and save your wishlist.</p>
        {apiMode === false && (
          <p className="text-sm mt-4 border border-warning/40 bg-surface rounded-sm px-3 py-2 text-muted">
            Demo mode — the API is not connected, so this creates an account on this device only.
            Start the backend to create a real account.
          </p>
        )}
        <form onSubmit={submit} className="space-y-4 mt-6">
          <div><label className="label">Full name</label><input value={form.fullName} onChange={(e) => set('fullName', e.target.value)} className="input mt-1" placeholder="e.g. Ahmed Raza" />{errors.fullName && <p className="text-error text-xs mt-1">{errors.fullName}</p>}</div>
          <div><label className="label">Email</label><input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className="input mt-1" placeholder="you@example.com" />{errors.email && <p className="text-error text-xs mt-1">{errors.email}</p>}</div>
          <div><label className="label">Phone</label><input value={form.phone} onChange={(e) => set('phone', e.target.value)} className="input mt-1" placeholder="03001234567" />{errors.phone && <p className="text-error text-xs mt-1">{errors.phone}</p>}</div>
          <div><label className="label">Password (min 8 characters)</label><input type="password" value={form.password} onChange={(e) => set('password', e.target.value)} className="input mt-1" placeholder="••••••••" />{errors.password && <p className="text-error text-xs mt-1">{errors.password}</p>}</div>
          <div><label className="label">Confirm password</label><input type="password" value={form.confirm} onChange={(e) => set('confirm', e.target.value)} className="input mt-1" placeholder="••••••••" />{errors.confirm && <p className="text-error text-xs mt-1">{errors.confirm}</p>}</div>
          {error && <p className="text-error text-sm">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="text-sm text-muted mt-4 text-center">Already have an account? <Link to="/login" className="text-accent font-medium">Log in</Link></p>
      </div>
    </div>
  );
}
