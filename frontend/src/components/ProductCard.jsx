// Everlane-style borderless product card: calm photo background, name +
// price below, hover reveals the second image, quick-add appears on hover
// (desktop) and as a tap button on mobile. Every button does something.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Star } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { formatPKR } from '../data/products';

export default function ProductCard({ product }) {
  const { addToCart, wishlist, toggleWishlist } = useStore();
  const [hover, setHover] = useState(false);
  const navigate = useNavigate();
  const inWishlist = wishlist.includes(product.id);
  const discount = product.originalPrice ? Math.round((1 - product.price / product.originalPrice) * 100) : 0;
  const defaultVariant = product.variants.find((v) => v.stock > 0);

  const quickAdd = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!defaultVariant) return;
    addToCart(product.id, defaultVariant.id, 1);
  };

  return (
    <div
      className="group"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <Link to={`/product/${product.id}`} className="block relative bg-surface2 overflow-hidden rounded">
        <img
          src={hover && product.images[1] ? product.images[1] : product.images[0]}
          alt={product.name}
          loading="lazy"
          className="w-full aspect-[4/5] object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
        {discount > 0 && (
          <span className="absolute top-2 left-2 bg-white text-accent text-[11px] font-semibold px-2 py-1 rounded-sm">-{discount}%</span>
        )}
        {product.isNew && (
          <span className="absolute top-2 right-2 bg-ink text-white text-[11px] font-semibold px-2 py-1 rounded-sm">NEW</span>
        )}
        <button
          onClick={(e) => { e.preventDefault(); toggleWishlist(product.id); }}
          aria-label={inWishlist ? 'Remove from wishlist' : 'Add to wishlist'}
          className={`absolute top-2 ${product.isNew ? 'right-14' : 'right-2'} bg-white p-2 rounded-full shadow-sm ${inWishlist ? 'text-accent' : 'text-ink'} hover:text-accent`}
        >
          <Heart size={16} fill={inWishlist ? 'currentColor' : 'none'} />
        </button>
        <button
          onClick={quickAdd}
          disabled={!defaultVariant}
          className="absolute bottom-0 left-0 right-0 bg-ink/90 text-white text-sm font-medium py-3 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity disabled:opacity-50"
        >
          {defaultVariant ? 'Quick add' : 'Out of stock'}
        </button>
      </Link>
      <div className="pt-3 flex items-start justify-between gap-2">
        <div>
          <Link to={`/product/${product.id}`} className="text-[15px] font-medium leading-snug hover:text-accent">{product.name}</Link>
          <div className="flex items-center gap-1 text-xs text-muted mt-1">
            <Star size={12} className="text-accent" fill="currentColor" /> {product.rating} ({product.reviews})
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="font-semibold text-[15px]">{formatPKR(product.price)}</p>
          {product.originalPrice && <p className="text-xs text-muted line-through">{formatPKR(product.originalPrice)}</p>}
        </div>
      </div>
      <button onClick={() => navigate(`/product/${product.id}`)} className="btn-ghost mt-1">Choose size</button>
    </div>
  );
}
