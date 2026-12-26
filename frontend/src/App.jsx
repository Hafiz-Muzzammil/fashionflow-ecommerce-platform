// FashionFlow — routes. Public shop + customer account + admin area.
// Route guards here are UX only; the API re-checks auth/roles on every call.
// The demo-mode banner is honest, not decorative: when the API cannot be
// reached the storefront runs on local sample data and says so.
import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import Header from './components/Header';
import Footer from './components/Footer';
import Toasts from './components/Toasts';
import Home from './pages/Home';
import Shop from './pages/Shop';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Login from './pages/Login';
import Register from './pages/Register';
import Account from './pages/Account';
import { useStore } from './context/StoreContext';

// Phase 6: the Admin page is the only page that imports Recharts (~400 kB).
// Lazy-loading it keeps Recharts out of the main bundle, so first paint for
// shoppers no longer downloads the dashboard charts. Admin loads on demand
// when a staff member opens /admin.
const Admin = lazy(() => import('./pages/Admin'));

function PageLoading() {
  return <p className="text-center text-muted py-16">Loading…</p>;
}

export default function App() {
  const { apiMode } = useStore();
  return (
    <div className="min-h-screen flex flex-col">
      <Header />
      {apiMode === false && (
        <p className="bg-surface border-b border-line text-center text-xs sm:text-[13px] text-muted py-2 px-4">
          Demo mode — API not connected. Showing sample data; logins, orders and stock are stored on this device only.
          Start the backend (README) to connect the live store.
        </p>
      )}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/product/:id" element={<ProductDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/account" element={<Account />} />
          <Route path="/account/wishlist" element={<Account />} />
          <Route
            path="/admin"
            element={(
              <Suspense fallback={<PageLoading />}>
                <Admin />
              </Suspense>
            )}
          />
          <Route
            path="/admin/*"
            element={(
              <Suspense fallback={<PageLoading />}>
                <Admin />
              </Suspense>
            )}
          />
          <Route path="*" element={<Home />} />
        </Routes>
      </main>
      <Footer />
      <Toasts />
    </div>
  );
}
