// Product detail — ASOS pattern: size/colour as buttons (not dropdowns),
// size-guide popup, 4–6 photos (2 in Phase 1 seed), reviews near the buy
// button, related products. Unavailable variants are disabled.
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Heart, Minus, Plus, Ruler, Star, Truck } from 'lucide-react';
import ProductCard from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { reviewsApi } from '../api/reviews';
import { formatPKR } from '../data/products';

const SIZE_GUIDE = [
  { size: 'S', chest: '36"', length: '27"' },
  { size: 'M', chest: '38"', length: '28"' },
  { size: 'L', chest: '40"', length: '29"' },
  { size: 'XL', chest: '42"', length: '30"' },
];

export default function ProductDetail() {
  const { id } = useParams();
  const { getProduct, products, addToCart, wishlist, toggleWishlist, toast, ensureProductDetail, apiMode, user, hasPurchased, submitReview } = useStore();
  const product = getProduct(id);
  const [image, setImage] = useState(0);
  const [size, setSize] = useState('');
  const [colour, setColour] = useState('');
  const [qty, setQty] = useState(1);
  const [showGuide, setShowGuide] = useState(false);
  const [apiReviews, setApiReviews] = useState(null);
  const [reviewForm, setReviewForm] = useState({ rating: 5, title: '', comment: '' });
  const [reviewMsg, setReviewMsg] = useState('');
  const [reviewDone, setReviewDone] = useState(false);
  const [localReviews, setLocalReviews] = useState([]);

  // In API mode the catalogue list carries no variants — fetch this
  // product's detail (variants + full image set) when the page opens.
  useEffect(() => { ensureProductDetail(id); setImage(0); setSize(''); setColour(''); }, [id, ensureProductDetail]);
  useEffect(() => {
    if (!apiMode || !product) return;
    reviewsApi.listForProduct(product.id).then((res) => setApiReviews(res.data || [])).catch(() => setApiReviews([]));
  }, [apiMode, product?.id]);

  const canReview = user?.role === 'Customer' && product && hasPurchased(product.id) && !reviewDone;
  const shownReviews = apiMode ? (apiReviews || []) : localReviews;

  const colours = useMemo(() => [...new Set(product?.variants.map((v) => v.colour) || [])], [product]);
  const sizes = useMemo(() => [...new Set(product?.variants.map((v) => v.size) || [])], [product]);
  const variant = product?.variants.find((v) => v.size === size && v.colour === colour);
  const related = products.filter((p) => p.category === product?.category && p.id !== product?.id).slice(0, 4);

  if (!product) {
    return (
      <div className="max-w-site mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-semibold">Product not found</h1>
        <Link to="/shop" className="btn-primary mt-6">Back to shop</Link>
      </div>
    );
  }

  const add = () => {
    if (!size || !colour) return toast('Please choose a size and colour first.');
    if (!variant || variant.stock < qty) return toast('Not enough stock in this size.');
    addToCart(product.id, variant.id, qty);
  };

  const submitMyReview = async (e) => {
    e.preventDefault();
    setReviewMsg('');
    if (reviewForm.rating < 1 || reviewForm.rating > 5) return setReviewMsg('Please choose a rating from 1 to 5 stars.');
    if (reviewForm.comment.trim().length < 3) return setReviewMsg('Please write a few words about the product.');
    const res = await submitReview(product.id, {
      rating: reviewForm.rating,
      title: reviewForm.title.trim() || undefined,
      comment: reviewForm.comment.trim(),
    });
    setReviewMsg(res.message);
    if (res.ok) {
      setReviewDone(true);
      if (res.demo) {
        setLocalReviews((r) => [...r, { ReviewId: Date.now(), Rating: reviewForm.rating, Title: reviewForm.title.trim(), Comment: reviewForm.comment.trim(), CustomerName: user.name, CreatedAt: new Date().toISOString().slice(0, 10) }]);
      }
    }
  };

  return (
    <div className="max-w-site mx-auto px-4 py-10">
      <p className="text-sm text-muted mb-6">
        <Link to="/" className="hover:text-accent">Home</Link> / <Link to="/shop" className="hover:text-accent">Shop</Link> / {product.name}
      </p>
      <div className="grid md:grid-cols-2 gap-10">
        {/* Gallery */}
        <div>
          <img src={product.images[image]} alt={product.name} className="w-full aspect-[4/5] object-cover bg-surface2 rounded" />
          <div className="flex gap-3 mt-3">
            {product.images.map((src, i) => (
              <button key={src} onClick={() => setImage(i)} aria-label={`View photo ${i + 1}`} className={`border rounded overflow-hidden ${image === i ? 'border-accent' : 'border-line'}`}>
                <img src={src} alt="" className="w-20 h-24 object-cover" />
              </button>
            ))}
          </div>
        </div>
        {/* Buy box */}
        <div>
          <h1 className="text-2xl md:text-3xl font-semibold">{product.name}</h1>
          <div className="flex items-center gap-2 mt-2">
            <span className="flex gap-0.5 text-accent">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={15} fill={i < Math.round(product.rating) ? 'currentColor' : 'none'} />)}</span>
            <span className="text-sm text-muted">{product.rating} · {product.reviews} reviews</span>
          </div>
          <div className="flex items-baseline gap-3 mt-4">
            <span className="text-2xl font-bold">{formatPKR(product.price)}</span>
            {product.originalPrice && <span className="text-muted line-through">{formatPKR(product.originalPrice)}</span>}
            {product.originalPrice && <span className="text-accent text-sm font-semibold">Save {formatPKR(product.originalPrice - product.price)}</span>}
          </div>
          <p className="text-muted leading-relaxed mt-4">{product.description}</p>

          {/* Colour — buttons with swatches */}
          <p className="label mt-8 mb-2">Colour {colour && <span className="normal-case tracking-normal text-ink font-medium">— {colour}</span>}</p>
          <div className="flex gap-2">
            {colours.map((c) => {
              const hex = product.variants.find((v) => v.colour === c)?.hex;
              return (
                <button key={c} onClick={() => setColour(c)} aria-label={`Colour ${c}`} className={`w-9 h-9 rounded-full border ${colour === c ? 'ring-2 ring-accent ring-offset-2' : 'border-line'}`} style={{ background: hex }} />
              );
            })}
          </div>

          {/* Size — buttons, unavailable disabled */}
          <div className="flex items-center justify-between mt-8 mb-2">
            <p className="label">Size {size && <span className="normal-case tracking-normal text-ink font-medium">— {size}</span>}</p>
            <button onClick={() => setShowGuide(true)} className="text-sm flex items-center gap-1 hover:text-accent"><Ruler size={15} /> Size guide</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {sizes.map((s) => {
              const available = product.variants.some((v) => v.size === s && (!colour || v.colour === colour) && v.stock > 0);
              return (
                <button key={s} disabled={!available} onClick={() => setSize(s)} className={`min-w-12 h-11 px-3 border rounded-sm text-sm font-medium ${size === s ? 'bg-ink text-white border-ink' : 'border-line hover:border-ink'} disabled:opacity-40 disabled:line-through disabled:cursor-not-allowed`}>
                  {s}
                </button>
              );
            })}
          </div>
          <p className="text-sm mt-3">
            {variant ? (variant.stock > 0 ? <span className="text-success font-medium">In stock — {variant.stock} left in {size} / {colour}</span> : <span className="text-error font-medium">Out of stock in this size</span>)
              : <span className="text-muted">Select a size and colour to see availability.</span>}
          </p>

          {/* Qty + actions */}
          <div className="flex gap-3 mt-6">
            <div className="flex items-center border border-line rounded-sm">
              <button onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Decrease quantity" className="px-3 h-11 hover:text-accent"><Minus size={16} /></button>
              <span className="w-8 text-center font-medium">{qty}</span>
              <button onClick={() => setQty(Math.min(10, qty + 1))} aria-label="Increase quantity" className="px-3 h-11 hover:text-accent"><Plus size={16} /></button>
            </div>
            <button onClick={add} className="btn-primary flex-1">Add to cart — {formatPKR(product.price * qty)}</button>
            <button onClick={() => toggleWishlist(product.id)} aria-label="Toggle wishlist" className={`border rounded-sm px-4 ${wishlist.includes(product.id) ? 'text-accent border-accent' : 'border-line'}`}>
              <Heart size={20} fill={wishlist.includes(product.id) ? 'currentColor' : 'none'} />
            </button>
          </div>
          <p className="text-sm text-muted mt-4 flex items-center gap-2"><Truck size={16} className="text-accent" /> Free delivery over Rs 5,000 · COD available · 7-day easy exchange</p>
          <p className="text-sm text-muted mt-1">SKU: {variant ? variant.sku : '—'} · Category: {product.category}</p>
        </div>
      </div>

      {/* Reviews — approved reviews from the API in live mode; the two
          seed quotes are shown only in demo mode when nothing was added. */}
      <section className="mt-14 border-t border-line pt-10">
        <h2 className="text-xl font-semibold">Customer reviews</h2>
        <p className="text-muted text-sm mt-1">{product.rating} out of 5 from {product.reviews} verified reviews.</p>
        <div className="grid md:grid-cols-2 gap-4 mt-6">
          {apiMode ? (
            shownReviews.length > 0 ? shownReviews.map((r) => (
              <blockquote key={r.ReviewId} className="border border-line rounded p-5">
                <span className="flex gap-0.5 text-accent">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={13} fill={i < r.Rating ? 'currentColor' : 'none'} />)}</span>
                {r.Title && <p className="font-medium mt-2">{r.Title}</p>}
                <p className="text-sm text-muted mt-1">{r.Comment}</p>
                <p className="text-xs text-muted mt-2">{r.CustomerName} · {String(r.CreatedAt || '').slice(0, 10)} · Verified buyer</p>
              </blockquote>
            )) : (
              <p className="text-sm text-muted md:col-span-2">No approved reviews yet for this product.</p>
            )
          ) : shownReviews.length > 0 ? shownReviews.map((r) => (
            <blockquote key={r.ReviewId} className="border border-line rounded p-5">
              <span className="flex gap-0.5 text-accent">{Array.from({ length: 5 }).map((_, i) => <Star key={i} size={13} fill={i < r.Rating ? 'currentColor' : 'none'} />)}</span>
              {r.Title && <p className="font-medium mt-2">{r.Title}</p>}
              <p className="text-sm text-muted mt-1">{r.Comment}</p>
              <p className="text-xs text-muted mt-2">{r.CustomerName} · {String(r.CreatedAt || '').slice(0, 10)} · Verified buyer</p>
            </blockquote>
          )) : (
            <>
              <blockquote className="border border-line rounded p-5"><p className="font-medium">Great quality for the price</p><p className="text-sm text-muted mt-1">Fabric is soft, stitching is neat and the fit is true to the size guide. — Verified buyer</p></blockquote>
              <blockquote className="border border-line rounded p-5"><p className="font-medium">Fast delivery, as described</p><p className="text-sm text-muted mt-1">Arrived in 3 days to Lahore. Colour matches the photos exactly. — Verified buyer</p></blockquote>
            </>
          )}
        </div>
        {canReview ? (
          <form onSubmit={submitMyReview} className="border border-line rounded p-6 mt-6 space-y-4 max-w-xl">
            <h3 className="font-semibold">Write a review</h3>
            <p className="text-sm text-muted -mt-2">You bought this product — your review will appear after approval.</p>
            <div>
              <p className="label mb-2">Your rating</p>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((s) => (
                  <button key={s} type="button" onClick={() => setReviewForm({ ...reviewForm, rating: s })} aria-label={`${s} star${s > 1 ? 's' : ''}`} className="text-accent">
                    <Star size={22} fill={s <= reviewForm.rating ? 'currentColor' : 'none'} />
                  </button>
                ))}
              </div>
            </div>
            <div><label className="label">Title (optional)</label><input value={reviewForm.title} onChange={(e) => setReviewForm({ ...reviewForm, title: e.target.value })} className="input mt-1" placeholder="e.g. Great quality for the price" /></div>
            <div><label className="label">Your review</label><textarea value={reviewForm.comment} onChange={(e) => setReviewForm({ ...reviewForm, comment: e.target.value })} className="input mt-1 h-24 py-2 resize-y" placeholder="How was the fabric, fit and delivery?" /></div>
            {reviewMsg && <p className={`text-sm ${reviewDone ? 'text-success' : 'text-error'}`}>{reviewMsg}</p>}
            <button className="btn-primary">Submit review</button>
          </form>
        ) : (
          <p className="text-sm text-muted mt-4">
            {user?.role === 'Customer'
              ? (reviewDone ? 'Thanks — your review was submitted.' : 'Bought this? You can leave a review here once your order is delivered.')
              : 'Log in as a customer to leave a review after your order is delivered.'}
          </p>
        )}
      </section>

      {/* Related */}
      <section className="mt-14">
        <h2 className="text-xl font-semibold">You may also like</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-8 mt-6">
          {related.map((p) => <ProductCard key={p.id} product={p} />)}
        </div>
      </section>

      {/* Size guide modal */}
      {showGuide && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowGuide(false)}>
          <div className="bg-white rounded p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center"><h3 className="text-lg font-semibold">Size guide</h3><button onClick={() => setShowGuide(false)} className="text-muted hover:text-ink text-xl px-2" aria-label="Close">×</button></div>
            <p className="text-sm text-muted mt-1">Measurements in inches. If you are between sizes, choose the larger one.</p>
            <table className="w-full mt-4 text-sm">
              <thead><tr className="text-left text-muted"><th className="py-2">Size</th><th>Chest</th><th>Length</th></tr></thead>
              <tbody>{SIZE_GUIDE.map((r) => <tr key={r.size} className="border-t border-line"><td className="py-2 font-medium">{r.size}</td><td>{r.chest}</td><td>{r.length}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
