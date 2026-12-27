// Homepage — research mix (docs/DESIGN-SYSTEM.md):
// Hero: full-bleed cinematic video (docs/HERO-REDESIGN.md)
// Categories: COS tiles · Cards: Everlane · Best sellers tabs: ASOS
// Story/lookbook: Reformation · Promise strip: ASOS/Reformation
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, RefreshCcw, ShieldCheck, Truck, Banknote, Star } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { categories, formatPKR } from '../data/products';

// Hero video: "Women Shopping for Clothes" by Sam Lion on Pexels (free
// licence, no attribution required) — two customers in a clothing boutique
// browse full racks, hold garments up and choose together; lively, real
// shopping movement directly related to this clothing store. Replaced the
// runway video (9512045) on 2026-12-16 after client feedback that it was
// not good / not related to the e-commerce website (the first video,
// 7668415, was rejected earlier for looking like just a wall).
// Verified 200 video/mp4. Desktop gets the 1280px file, smaller screens
// the light 640px file; the matching poster image shows instantly and
// stays if the video fails.
const HERO_VIDEO_HD = 'https://videos.pexels.com/video-files/5707909/5707909-hd_1280_720_25fps.mp4';
const HERO_VIDEO_SD = 'https://videos.pexels.com/video-files/5707909/5707909-sd_640_360_25fps.mp4';
const HERO_POSTER = 'https://images.pexels.com/videos/5707909/pexels-photo-5707909.jpeg?auto=compress&cs=tinysrgb&w=1920';

const PROMISES = [
  { icon: Banknote, title: 'Cash on Delivery', text: 'Pay when your order arrives' },
  { icon: RefreshCcw, title: 'Easy 7-day exchange', text: 'No questions asked returns' },
  { icon: Truck, title: 'Fast delivery', text: '2–4 working days nationwide' },
  { icon: ShieldCheck, title: 'Secure shopping', text: 'Your details stay private' },
];

const TESTIMONIALS = [
  { name: 'Fatima Noor, Karachi', text: 'The lawn 2-piece quality is better than what I expected at this price. Colours stayed bright after washing.', rating: 5 },
  { name: 'Ahmed Raza, Islamabad', text: 'Ordered jeans on Monday, delivered by Thursday. COD made it easy — will order again.', rating: 5 },
  { name: 'Maryam Siddiqui, Lahore', text: 'My daughter loves the yellow frock. Stitching is neat and the size chart was accurate.', rating: 4 },
];

export default function Home() {
  const { products } = useStore();
  const [tab, setTab] = useState('men');
  const [videoError, setVideoError] = useState(false);
  const newArrivals = products.filter((p) => p.isNew).slice(0, 8);
  const bestSellers = products.filter((p) => p.bestseller && p.category === tab).slice(0, 4);

  return (
    <div>
      {/* Hero — full-bleed cinematic video, poster image underneath as
          instant paint + fallback if the video cannot load. */}
      <section className="relative isolate overflow-hidden bg-ink text-white">
        <img src={HERO_POSTER} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover" />
        {!videoError && (
          <video
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            poster={HERO_POSTER}
            onError={() => setVideoError(true)}
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover"
          >
            <source media="(min-width: 1024px)" src={HERO_VIDEO_HD} type="video/mp4" />
            <source src={HERO_VIDEO_SD} type="video/mp4" />
          </video>
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/45 to-black/15" aria-hidden="true" />
        <div className="relative max-w-site mx-auto px-4 flex items-center min-h-[70vh] md:min-h-[85vh] py-20">
          <div className="max-w-2xl">
            <p className="hero-fade hero-fade-1 text-xs font-medium uppercase tracking-[0.12em] text-white/80">New season · Winter 2026</p>
            <h1 className="hero-fade hero-fade-2 text-5xl md:text-7xl font-semibold leading-[1.02] mt-4">Dress well.<br />Feel at home.</h1>
            <p className="hero-fade hero-fade-3 text-white/85 text-base md:text-lg mt-5 max-w-xl leading-relaxed">Premium everyday clothing for men, women and kids — honest prices, careful stitching, delivered to your door with Cash on Delivery.</p>
            <div className="hero-fade hero-fade-4 flex flex-wrap gap-3 mt-9">
              <Link to="/shop" className="btn-primary">Shop new arrivals <ArrowRight size={17} /></Link>
              <Link to="/shop?category=sale" className="inline-flex items-center justify-center gap-2 font-medium rounded-sm px-6 h-11 border border-white text-white hover:bg-white hover:text-ink transition-colors">Sale up to 40% off</Link>
            </div>
            <p className="hero-fade hero-fade-4 text-sm text-white/75 mt-7">Cash on Delivery · Free delivery over Rs 5,000 · From {formatPKR(999)}</p>
          </div>
        </div>
      </section>

      {/* Promise strip */}
      <section className="border-b border-line">
        <div className="max-w-site mx-auto px-4 py-6 grid grid-cols-2 md:grid-cols-4 gap-6">
          {PROMISES.map(({ icon: Icon, title, text }) => (
            <div key={title} className="flex gap-3 items-start">
              <Icon size={22} className="text-accent shrink-0 mt-0.5" />
              <div><p className="text-sm font-semibold">{title}</p><p className="text-xs text-muted mt-0.5">{text}</p></div>
            </div>
          ))}
        </div>
      </section>

      {/* Categories — COS tiles */}
      <section className="max-w-site mx-auto px-4 py-14 md:py-20">
        <div className="flex items-end justify-between">
          <div><p className="label">Shop by category</p><h2 className="text-2xl md:text-3xl font-semibold mt-2">Find your style</h2></div>
          <Link to="/shop" className="btn-ghost hidden sm:inline-flex">View all</Link>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-8">
          {categories.map((c) => (
            <Link key={c.slug} to={`/shop?category=${c.slug}`} className="group relative bg-surface2 overflow-hidden rounded transition duration-200 hover:-translate-y-1 hover:shadow-lg">
              <img src={c.image} alt={c.name} loading="lazy" className="w-full aspect-[4/3] object-cover transition-transform duration-200 group-hover:scale-[1.03]" />
              <span className="absolute bottom-0 left-0 right-0 bg-white/95 px-4 py-3 flex justify-between items-center">
                <span className="font-medium">{c.name}</span><ArrowRight size={16} className="text-accent" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* New arrivals — Everlane cards */}
      <section className="bg-surface">
        <div className="max-w-site mx-auto px-4 py-14 md:py-20">
          <p className="label">Just landed</p>
          <h2 className="text-2xl md:text-3xl font-semibold mt-2">New arrivals</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-8 mt-8">
            {newArrivals.map((p) => <ProductCard key={p.id} product={p} />)}
          </div>
        </div>
      </section>

      {/* Best sellers — ASOS tabs */}
      <section className="max-w-site mx-auto px-4 py-14 md:py-20">
        <p className="label">Most loved</p>
        <h2 className="text-2xl md:text-3xl font-semibold mt-2">Best sellers</h2>
        <div className="flex gap-2 mt-6">
          {[{ k: 'men', l: 'Men' }, { k: 'women', l: 'Women' }, { k: 'kids', l: 'Kids' }].map((t) => (
            <button key={t.k} onClick={() => setTab(t.k)} className={`px-5 h-10 rounded-sm text-sm font-medium border ${tab === t.k ? 'bg-ink text-white border-ink' : 'bg-white border-line hover:border-ink'}`}>
              {t.l}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-8 mt-8">
          {bestSellers.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      {/* Offer banner — one banner only (H&M rule) */}
      <section className="max-w-site mx-auto px-4">
        <div className="bg-accent-light rounded px-6 py-10 md:px-12 flex flex-col md:flex-row md:items-center gap-6">
          <div className="flex-1">
            <p className="label !text-accent">Limited time</p>
            <h2 className="text-2xl md:text-3xl font-semibold mt-2">Eid Collection — flat 20% off with code EID20</h2>
            <p className="text-muted text-sm mt-2">On orders over Rs 3,000. Apply the code at checkout.</p>
          </div>
          <Link to="/shop?category=eastern-wear" className="btn-primary shrink-0">Shop Eid collection</Link>
        </div>
      </section>

      {/* Lookbook — Reformation storytelling */}
      <section className="max-w-site mx-auto px-4 py-14 md:py-20 grid md:grid-cols-2 gap-8 items-center">
        <img src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?w=1000&q=80" alt="Inside the FashionFlow store — the lookbook" loading="lazy" className="w-full aspect-[4/3] object-cover rounded" />
        <div>
          <p className="label">The lookbook</p>
          <h2 className="text-2xl md:text-3xl font-semibold mt-2">Made for real life in Pakistan</h2>
          <p className="text-muted mt-4 leading-relaxed">Breathable lawn for summer, warm fleece for winter, and eastern wear cut for comfort — not just for photos. Every piece is checked for stitching, shrinkage and colour fastness before it ships.</p>
          <Link to="/shop?category=winter-wear" className="btn-secondary mt-6">Explore winter wear</Link>
        </div>
      </section>

      {/* Testimonials */}
      <section className="bg-surface">
        <div className="max-w-site mx-auto px-4 py-14 md:py-20">
          <p className="label">What customers say</p>
          <h2 className="text-2xl md:text-3xl font-semibold mt-2">Loved across Pakistan</h2>
          <div className="grid md:grid-cols-3 gap-6 mt-8">
            {TESTIMONIALS.map((t) => (
              <figure key={t.name} className="bg-white border border-line rounded p-6">
                <div className="flex gap-0.5 text-accent">{Array.from({ length: t.rating }).map((_, i) => <Star key={i} size={15} fill="currentColor" />)}</div>
                <blockquote className="text-[15px] leading-relaxed mt-3">“{t.text}”</blockquote>
                <figcaption className="text-sm text-muted mt-4">{t.name}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
