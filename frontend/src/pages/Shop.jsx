// Shop / catalogue — search, filters (category, size, colour, price),
// sorting and pagination. Phase 3: products come from StoreContext (live
// API catalogue when connected, seed data in demo mode). Size/colour
// filters skip products whose variants have not loaded yet, so a product
// is never hidden just because its detail request is still in flight.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ProductCard from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { categories } from '../data/products';

const SIZES = ['S', 'M', 'L', 'XL'];
const COLOURS = ['Black', 'White'];
const PAGE_SIZE = 12;

export default function Shop() {
  const { products } = useStore();
  const [params, setParams] = useSearchParams();
  const [size, setSize] = useState('');
  const [colour, setColour] = useState('');
  const [maxPrice, setMaxPrice] = useState(15000);
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  const category = params.get('category') || '';
  const q = (params.get('q') || '').toLowerCase();

  const setCategory = (slug) => {
    setPage(1);
    if (!slug) params.delete('category'); else params.set('category', slug);
    setParams(params);
  };

  const filtered = useMemo(() => {
    let list = products.filter((p) => {
      if (category && category !== 'sale' && p.category !== category && p.parentCategory !== category) return false;
      if (category === 'sale' && !p.originalPrice) return false;
      if (q && !(p.name + ' ' + p.description).toLowerCase().includes(q)) return false;
      if (p.price > maxPrice) return false;
      if (size && p.variants.length > 0 && !p.variants.some((v) => v.size === size && v.stock > 0)) return false;
      if (colour && p.variants.length > 0 && !p.variants.some((v) => v.colour === colour && v.stock > 0)) return false;
      return true;
    });
    if (sort === 'price-asc') list = [...list].sort((a, b) => a.price - b.price);
    if (sort === 'price-desc') list = [...list].sort((a, b) => b.price - a.price);
    if (sort === 'popular') list = [...list].sort((a, b) => b.reviews - a.reviews);
    if (sort === 'newest') list = [...list].sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0));
    return list;
  }, [products, category, q, maxPrice, size, colour, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const clearFilters = () => { setSize(''); setColour(''); setMaxPrice(15000); setSort('newest'); setCategory(''); setPage(1); };

  return (
    <div className="max-w-site mx-auto px-4 py-10">
      <p className="label">FashionFlow</p>
      <h1 className="text-3xl font-semibold mt-2">{q ? `Results for “${params.get('q')}”` : category ? (categories.find((c) => c.slug === category)?.name || 'Shop') : 'Shop all'}</h1>
      <p className="text-muted text-sm mt-1">{filtered.length} product{filtered.length === 1 ? '' : 's'}</p>

      <div className="grid lg:grid-cols-[220px_1fr] gap-8 mt-8">
        {/* Filters */}
        <aside className="space-y-6">
          <div>
            <p className="label mb-2">Category</p>
            <div className="flex flex-col items-start gap-1">
              <button onClick={() => setCategory('')} className={`text-sm py-1 hover:text-accent ${!category ? 'font-semibold text-accent' : ''}`}>All products</button>
              {categories.map((c) => (
                <button key={c.slug} onClick={() => setCategory(c.slug)} className={`text-sm py-1 hover:text-accent ${category === c.slug ? 'font-semibold text-accent' : ''}`}>{c.name}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="label mb-2">Size</p>
            <div className="flex flex-wrap gap-2">
              {SIZES.map((s) => (
                <button key={s} onClick={() => { setSize(size === s ? '' : s); setPage(1); }} className={`w-10 h-10 text-sm border rounded-sm ${size === s ? 'bg-ink text-white border-ink' : 'border-line hover:border-ink'}`}>{s}</button>
              ))}
            </div>
          </div>
          <div>
            <p className="label mb-2">Colour</p>
            <div className="flex gap-2">
              {COLOURS.map((c) => (
                <button key={c} onClick={() => { setColour(colour === c ? '' : c); setPage(1); }} aria-label={c} className={`w-8 h-8 rounded-full border ${colour === c ? 'ring-2 ring-accent ring-offset-2' : 'border-line'}`} style={{ background: c === 'Black' ? '#111' : '#fff' }} />
              ))}
            </div>
          </div>
          <div>
            <p className="label mb-2">Max price: Rs {maxPrice.toLocaleString()}</p>
            <input type="range" min={999} max={15000} step={100} value={maxPrice} onChange={(e) => { setMaxPrice(Number(e.target.value)); setPage(1); }} className="w-full accent-[#0F766E]" aria-label="Maximum price" />
          </div>
          <button onClick={clearFilters} className="btn-ghost">Clear all filters</button>
        </aside>

        {/* Results */}
        <div>
          <div className="flex justify-between items-center mb-6">
            <p className="text-sm text-muted">Showing {pageItems.length} of {filtered.length}</p>
            <select value={sort} onChange={(e) => setSort(e.target.value)} className="select" aria-label="Sort products">
              <option value="newest">Newest first</option>
              <option value="price-asc">Price: low to high</option>
              <option value="price-desc">Price: high to low</option>
              <option value="popular">Most popular</option>
            </select>
          </div>
          {pageItems.length === 0 ? (
            <div className="border border-line rounded p-10 text-center">
              <p className="font-medium">No products match these filters.</p>
              <p className="text-sm text-muted mt-1">Try a different size, colour or price range.</p>
              <button onClick={clearFilters} className="btn-primary mt-5">Clear filters</button>
            </div>
          ) : (
            <div className="grid grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-8">
              {pageItems.map((p) => <ProductCard key={p.id} product={p} />)}
            </div>
          )}
          {totalPages > 1 && (
            <div className="flex justify-center gap-2 mt-10">
              <button disabled={page === 1} onClick={() => setPage(page - 1)} className="btn-secondary !px-4 disabled:opacity-40">Previous</button>
              <span className="self-center text-sm">Page {page} of {totalPages}</span>
              <button disabled={page === totalPages} onClick={() => setPage(page + 1)} className="btn-secondary !px-4 disabled:opacity-40">Next</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
