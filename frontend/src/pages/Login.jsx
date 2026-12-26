// Login — POST /api/auth/login via StoreContext when the API is connected,
// device-local demo fallback when it is not. Registration lives at
// /register. No demo credentials are shown anywhere in the UI (removed for
// real client delivery — see docs/DELIVERY-CHECKLIST.md).
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useStore } from '../context/StoreContext';

export default function Login() {
  const { login, apiMode } = useStore();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const attempt = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    const res = await login(email.trim(), password);
    setBusy(false);
    if (!res.ok) return setError(res.message);
    navigate(res.user.role === 'Customer' ? '/account' : '/admin');
  };

  return (
    <div className="max-w-site mx-auto px-4 py-14">
      <div className="max-w-md mx-auto border border-line rounded p-8">
        <h1 className="text-2xl font-semibold">Log in</h1>
        <p className="text-muted text-sm mt-1">Welcome back to FashionFlow.</p>
        {apiMode === false && (
          <p className="text-sm mt-4 border border-warning/40 bg-surface rounded-sm px-3 py-2 text-muted">
            Demo mode — the API is not connected, so this login is checked on this device only and no real account is used.
          </p>
        )}
        <form onSubmit={attempt} className="space-y-4 mt-6">
          <div><label className="label">Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="input mt-1" placeholder="you@example.com" required /></div>
          <div><label className="label">Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="input mt-1" placeholder="••••••••" required /></div>
          {error && <p className="text-error text-sm">{error}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="text-sm text-muted mt-4 text-center">New here? <Link to="/register" className="text-accent font-medium">Create an account</Link></p>
      </div>
    </div>
  );
}
