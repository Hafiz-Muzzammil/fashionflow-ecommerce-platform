import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Facebook, Instagram, Mail, MapPin, Phone } from 'lucide-react';
import { useStore } from '../context/StoreContext';

export default function Footer() {
  const { subscribe, toast } = useStore();
  const [email, setEmail] = useState('');

  const onSubscribe = async (e) => {
    e.preventDefault();
    const res = await subscribe(email);
    toast(res.message);
    if (res.ok) setEmail('');
  };

  return (
    <footer className="bg-surface mt-16">
      {/* Newsletter */}
      <div className="border-y border-line">
        <div className="max-w-site mx-auto px-4 py-10 flex flex-col md:flex-row md:items-center gap-6">
          <div className="flex-1">
            <h3 className="text-xl font-semibold">Join the FashionFlow list</h3>
            <p className="text-muted text-sm mt-1">New arrivals, exclusive offers and Eid collections — once a week, no spam.</p>
          </div>
          <form onSubmit={onSubscribe} className="flex w-full md:w-auto">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email address" className="input !rounded-r-none flex-1 md:w-72" aria-label="Email address" />
            <button className="btn-primary !rounded-l-none">Subscribe</button>
          </form>
        </div>
      </div>
      {/* Links */}
      <div className="max-w-site mx-auto px-4 py-12 grid grid-cols-2 md:grid-cols-4 gap-8">
        <div>
          <p className="text-lg font-bold">Fashion<span className="text-accent">Flow</span></p>
          <p className="text-sm text-muted mt-2 leading-relaxed">Premium clothing for men, women and kids — made for Pakistan, delivered across the country.</p>
          <div className="flex gap-3 mt-4">
            <a href="https://facebook.com/fashionflow.pk" target="_blank" rel="noreferrer" aria-label="Facebook" className="text-muted hover:text-accent"><Facebook size={20} /></a>
            <a href="https://instagram.com/fashionflow.pk" target="_blank" rel="noreferrer" aria-label="Instagram" className="text-muted hover:text-accent"><Instagram size={20} /></a>
            <a href="mailto:hello@fashionflow.pk" aria-label="Email" className="text-muted hover:text-accent"><Mail size={20} /></a>
          </div>
        </div>
        <div>
          <p className="label mb-3">Shop</p>
          <ul className="space-y-2 text-sm">
            <li><Link to="/shop?category=men" className="hover:text-accent">Men</Link></li>
            <li><Link to="/shop?category=women" className="hover:text-accent">Women</Link></li>
            <li><Link to="/shop?category=kids" className="hover:text-accent">Kids</Link></li>
            <li><Link to="/shop?category=sale" className="hover:text-accent">Sale</Link></li>
          </ul>
        </div>
        <div>
          <p className="label mb-3">Help</p>
          <ul className="space-y-2 text-sm">
            <li><Link to="/account" className="hover:text-accent">Track your order</Link></li>
            <li><Link to="/account" className="hover:text-accent">Returns & exchange (7 days)</Link></li>
            <li><Link to="/cart" className="hover:text-accent">Delivery information</Link></li>
            <li><Link to="/login" className="hover:text-accent">My account</Link></li>
          </ul>
        </div>
        <div>
          <p className="label mb-3">Contact</p>
          <ul className="space-y-2 text-sm text-muted">
            <li className="flex gap-2"><MapPin size={16} className="shrink-0 mt-0.5" /> Gulberg III, Lahore, Pakistan</li>
            <li className="flex gap-2"><Phone size={16} className="shrink-0 mt-0.5" /> +92 300 1234567</li>
            <li className="flex gap-2"><Mail size={16} className="shrink-0 mt-0.5" /> hello@fashionflow.pk</li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line">
        <div className="max-w-site mx-auto px-4 py-4 flex flex-col sm:flex-row justify-between gap-2 text-xs text-muted">
          <span>© 2026 FashionFlow. All rights reserved.</span>
          <span>Cash on Delivery available · Prices in PKR</span>
        </div>
      </div>
    </footer>
  );
}
