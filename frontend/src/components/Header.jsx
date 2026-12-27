import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Heart, Menu, Search, ShoppingBag, User, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';

const NAV = [
  { to: '/shop?category=men', label: 'Men' },
  { to: '/shop?category=women', label: 'Women' },
  { to: '/shop?category=kids', label: 'Kids' },
  { to: '/shop?category=eastern-wear', label: 'Eastern' },
  { to: '/shop?category=winter-wear', label: 'Winter' },
  { to: '/shop?category=sale', label: 'Sale' },
];

export default function Header() {
  const { cart, wishlist, user, logout } = useStore();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const cartCount = cart.reduce((s, l) => s + l.qty, 0);

  const search = (e) => {
    e.preventDefault();
    navigate(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop');
    setMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-white">
      <div className="bg-ink text-white text-center text-xs sm:text-[13px] py-2 px-4">
        Free delivery on orders over Rs 5,000 &nbsp;·&nbsp; Cash on Delivery available
      </div>
      <div className="border-b border-line">
        <div className="max-w-site mx-auto px-4 h-16 flex items-center gap-4">
          <button className="lg:hidden p-2 -ml-2" onClick={() => setMenuOpen(!menuOpen)} aria-label="Menu">
            {menuOpen ? <X size={22} /> : <Menu size={22} />}
          </button>
          <Link to="/" className="text-xl sm:text-2xl font-bold tracking-tight">
            Fashion<span className="text-accent">Flow</span>
          </Link>
          <nav className="hidden lg:flex items-center gap-6 ml-8">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => `text-sm font-medium hover:text-accent ${isActive ? 'text-accent' : ''}`}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <form onSubmit={search} className="hidden md:flex flex-1 max-w-xs ml-auto items-center border border-line rounded-sm overflow-hidden focus-within:border-accent">
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products…" className="flex-1 h-9 px-3 text-sm outline-none" aria-label="Search products" />
            <button className="px-3 h-9 text-muted hover:text-accent" aria-label="Search"><Search size={18} /></button>
          </form>
          <div className="flex items-center gap-1 ml-auto md:ml-0">
            <Link to="/account/wishlist" className="relative p-2 hover:text-accent" aria-label="Wishlist">
              <Heart size={21} />
              {wishlist.length > 0 && <span className="absolute top-0 right-0 bg-accent text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">{wishlist.length}</span>}
            </Link>
            <Link to="/cart" className="relative p-2 hover:text-accent" aria-label="Cart">
              <ShoppingBag size={21} />
              {cartCount > 0 && <span className="absolute top-0 right-0 bg-accent text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">{cartCount}</span>}
            </Link>
            {user ? (
              <div className="flex items-center gap-1">
                <Link to={user.role === 'Customer' ? '/account' : '/admin'} className="hidden sm:flex items-center gap-1.5 p-2 text-sm font-medium hover:text-accent">
                  <User size={20} /> {user.name.split(' ')[0]}
                </Link>
                <button onClick={logout} className="text-sm text-muted hover:text-error px-2">Logout</button>
              </div>
            ) : (
              <Link to="/login" className="p-2 hover:text-accent" aria-label="Login"><User size={21} /></Link>
            )}
          </div>
        </div>
        {/* Mobile search */}
        <form onSubmit={search} className="md:hidden px-4 pb-3 flex items-center border border-line rounded-sm mx-4 mb-3 overflow-hidden">
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products…" className="flex-1 h-9 text-sm outline-none" aria-label="Search products" />
          <button className="text-muted" aria-label="Search"><Search size={18} /></button>
        </form>
      </div>
      {menuOpen && (
        <nav className="lg:hidden border-b border-line bg-white px-4 py-2 flex flex-col">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} onClick={() => setMenuOpen(false)} className="py-2.5 text-[15px] font-medium border-b border-line last:border-0">
              {n.label}
            </NavLink>
          ))}
          <Link to="/shop" onClick={() => setMenuOpen(false)} className="py-2.5 text-[15px] font-medium text-accent">Shop All</Link>
        </nav>
      )}
    </header>
  );
}
