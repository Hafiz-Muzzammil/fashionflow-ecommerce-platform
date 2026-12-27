// Global store state — Phase 3: wired to the real API when it is reachable,
// graceful local demo fallback when it is not.
//
// How it works:
//  - On boot the context probes GET /api/health. If the API answers, apiMode
//    is true: products come from GET /api/products (enriched per product
//    with GET /api/products/:id, because the list rows carry no variants),
//    and cart / wishlist / orders / coupons / checkout go through the API.
//  - If the API does not answer, apiMode is false and everything runs on
//    the local seed data in src/data/products.js (cart, orders and auth
//    persist in localStorage, exactly as in Phase 1). A "Demo mode" banner
//    in App.jsx says so honestly — nothing is faked as a live order.
//  - The backend is always the authority on money: checkout sends only
//    variantIds + quantities + coupon code; totals are recomputed server-
//    side (backend/utils/pricing.js). The local totals here are display only.
//  - API rows are PascalCase (ProductId, BasePrice, …); they are normalised
//    to the seed shape ({ id, name, price, variants: [{ id, size, colour,
//    hex, sku, price, stock }] }) so no page needs to know which mode it is in.
import { createContext, useContext, useEffect, useMemo, useRef, useState, useCallback } from 'react';
import api, { apiErrorMessage, TOKEN_KEY } from '../api/client';
import { authApi } from '../api/auth';
import { productsApi } from '../api/products';
import { cartApi } from '../api/cart';
import { ordersApi } from '../api/orders';
import { couponsApi } from '../api/coupons';
import { wishlistApi } from '../api/wishlist';
import { reviewsApi } from '../api/reviews';
import { newsletterApi } from '../api/newsletter';
import { products as seedProducts, seedOrders, coupons, storeSettings, demoUsers } from '../data/products';

const StoreContext = createContext(null);
export const useStore = () => useContext(StoreContext);

const load = (key, fallback) => {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; }
};
const save = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full/blocked */ } };

// --- Normalisation: API (PascalCase) -> seed shape used by every page ---
const normalizeVariant = (v) => ({
  id: v.VariantId, size: v.Size, colour: v.Colour, hex: v.ColourHex || '#111111',
  sku: v.SKU, price: Number(v.Price), stock: Number(v.StockQty),
});
const normalizeProduct = (row) => ({
  id: row.ProductId,
  name: row.Name,
  slug: row.Slug,
  category: row.CategorySlug || (row.CategoryName || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  parentCategory: row.ParentCategorySlug || '',
  categoryName: row.CategoryName || '',
  price: Number(row.BasePrice),
  originalPrice: row.OriginalPrice != null ? Number(row.OriginalPrice) : null,
  costPrice: row.CostPrice != null ? Number(row.CostPrice) : null,
  rating: Number(row.AverageRating || 0),
  reviews: Number(row.ReviewCount || 0),
  description: row.Description || '',
  images: [row.ImageUrl, row.SecondImageUrl].filter(Boolean),
  featured: !!row.IsFeatured,
  bestseller: !!row.IsBestSeller,
  isNew: !!row.IsNewArrival,
  stock: Number(row.StockQty || 0),
  variants: (row.Variants || []).map(normalizeVariant),
  _detailLoaded: false,
});
const normalizeProductDetail = (d) => ({
  ...normalizeProduct(d),
  images: d.images?.length ? d.images.map((i) => i.ImageUrl) : (d.ImageUrl ? [d.ImageUrl] : []),
  variants: (d.variants || []).map(normalizeVariant),
  _detailLoaded: true,
});
const mapCartLine = (it) => ({
  productId: it.ProductId, variantId: it.VariantId, qty: Number(it.Quantity),
  cartItemId: it.CartItemId, price: Number(it.Price), name: it.ProductName,
  size: it.Size, colour: it.Colour, sku: it.SKU, stock: Number(it.StockQty),
  image: it.ImageUrl || null,
});
const mapOrderItem = (it) => ({
  productId: it.ProductId, name: it.ProductName, size: it.Size, colour: it.Colour,
  price: Number(it.UnitPrice), cost: it.CostPrice != null ? Number(it.CostPrice) : null,
  qty: Number(it.Quantity), sku: it.SKU, image: it.ImageUrl || null,
});
const mapOrder = (o) => ({
  id: o.OrderId, number: o.OrderNumber,
  customer: o.ShippingName || o.CustomerName || '',
  city: o.ShippingCity || '',
  total: Number(o.TotalAmount), subtotal: Number(o.Subtotal || 0),
  discount: Number(o.DiscountAmount || 0), delivery: Number(o.DeliveryCharge || 0),
  tax: Number(o.TaxAmount || 0),
  status: o.OrderStatus, payment: o.PaymentMethod, paymentStatus: o.PaymentStatus,
  // Payment verification + refund (from the Payments rows when the detail
  // endpoint provides them): ref like MOCK-FF-… means the mock sandbox
  // verified it; a Refunded payment means the full order total was refunded.
  payments: (o.payments || []).map((p) => ({
    method: p.PaymentMethod, amount: Number(p.Amount), ref: p.TransactionRef || null, status: p.Status,
  })),
  paymentRef: o.payments?.[0]?.TransactionRef || null,
  refundAmount: (o.payments || []).filter((p) => p.Status === 'Refunded')
    .reduce((s, p) => s + Number(p.Amount || 0), 0),
  phone: o.ShippingPhone || '',
  address: [o.ShippingAddress, o.ShippingCity, o.ShippingPostalCode].filter(Boolean).join(', '),
  date: String(o.CreatedAt || '').slice(0, 10),
  items: (o.items || []).map(mapOrderItem),
  history: (o.history || []).map((h) => ({
    status: h.NewStatus, from: h.OldStatus,
    date: String(h.ChangedAt || '').slice(0, 19).replace('T', ' '),
    by: h.ChangedByName || null, notes: h.Notes || null,
  })),
  couponCode: o.CouponCode || null,
});
const mapAddress = (a) => ({
  id: a.AddressId, fullName: a.FullName, phone: a.Phone,
  addressLine1: a.AddressLine1, addressLine2: a.AddressLine2 || '',
  city: a.City, postalCode: a.PostalCode || '', province: a.Province || '',
  isDefault: !!a.IsDefault,
});
const toApiAddress = (a) => ({
  fullName: a.fullName, phone: a.phone, addressLine1: a.addressLine1,
  addressLine2: a.addressLine2 || undefined, city: a.city,
  postalCode: a.postalCode || undefined, province: a.province || undefined,
  isDefault: !!a.isDefault,
});

export function StoreProvider({ children }) {
  const [products, setProducts] = useState(seedProducts);
  const [cart, setCart] = useState(() => load('ff-cart', [])); // [{productId, variantId, qty, cartItemId?, price?}]
  const [wishlist, setWishlist] = useState(() => load('ff-wishlist', [])); // [productId]
  const [user, setUser] = useState(() => load('ff-user', null));
  const [orders, setOrders] = useState(() => load('ff-orders', seedOrders));
  const [coupon, setCoupon] = useState(() => load('ff-coupon', null));
  const [addresses, setAddresses] = useState(() => load('ff-addresses', []));
  const [toasts, setToasts] = useState([]);
  const [subscribers, setSubscribers] = useState(() => load('ff-subscribers', ['fatima.noor@gmail.com', 'ahmed.raza@gmail.com']));
  // apiMode: null = not probed yet, true = API reachable, false = demo mode.
  const [apiMode, setApiMode] = useState(null);
  const [loadingProducts, setLoadingProducts] = useState(false);

  const apiModeRef = useRef(null);
  const productsRef = useRef(products);
  const booted = useRef(false);
  useEffect(() => { apiModeRef.current = apiMode; }, [apiMode]);
  useEffect(() => { productsRef.current = products; }, [products]);

  useEffect(() => save('ff-cart', cart), [cart]);
  useEffect(() => save('ff-wishlist', wishlist), [wishlist]);
  useEffect(() => save('ff-user', user), [user]);
  useEffect(() => save('ff-orders', orders), [orders]);
  useEffect(() => save('ff-coupon', coupon), [coupon]);
  useEffect(() => save('ff-addresses', addresses), [addresses]);
  useEffect(() => save('ff-subscribers', subscribers), [subscribers]);

  const toast = useCallback((message) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t, { id, message }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  }, []);

  const getProduct = useCallback((id) => productsRef.current.find((p) => String(p.id) === String(id)), []);
  const getVariant = useCallback((product, variantId) => product?.variants.find((v) => String(v.id) === String(variantId)), []);

  // --- Products from the API ---------------------------------------------
  const refreshProducts = useCallback(async () => {
    if (!apiModeRef.current) return;
    setLoadingProducts(true);
    try {
      const res = await productsApi.list({ limit: 48 });
      const rows = (res.data || []).map(normalizeProduct);
      if (!rows.length) { setLoadingProducts(false); return; }
      setProducts(rows);
      // The list carries no variants; enrich each product with its detail
      // (variants + full image set) so size/colour filters, quick-add and
      // the admin low-stock table keep working.
      const details = await Promise.allSettled(rows.map((r) => productsApi.get(r.id)));
      setProducts((prev) => prev.map((p) => {
        const d = details.find((x) => x.status === 'fulfilled' && x.value?.data?.ProductId === p.id);
        return d ? normalizeProductDetail(d.value.data) : p;
      }));
    } catch (e) {
      toast('API is up but the catalogue could not be loaded — showing sample products.');
    } finally {
      setLoadingProducts(false);
    }
  }, [toast]);

  // Fetch (and cache) one product's variants/images from the API.
  const ensureProductDetail = useCallback(async (productId) => {
    const current = getProduct(productId);
    if (!apiModeRef.current || !current || current._detailLoaded) return current;
    try {
      const res = await productsApi.get(productId);
      const merged = normalizeProductDetail(res.data);
      setProducts((prev) => prev.map((p) => (p.id === merged.id ? merged : p)));
      return merged;
    } catch {
      return current;
    }
  }, [getProduct]);

  // --- Admin product CRUD (Phase 4) ---------------------------------------
  // The Admin form builds one payload shape; API mode sends it straight to
  // POST/PUT /api/products, demo mode converts it to the local seed shape
  // so the same form works offline. Returns { ok, message }.
  const toApiProduct = (payload) => ({
    name: payload.name,
    categoryId: Number(payload.categoryId),
    brand: payload.brand || 'FashionFlow',
    basePrice: Number(payload.basePrice),
    originalPrice: payload.originalPrice === '' || payload.originalPrice == null ? null : Number(payload.originalPrice),
    costPrice: payload.costPrice === '' || payload.costPrice == null ? null : Number(payload.costPrice),
    description: payload.description || '',
    isFeatured: !!payload.isFeatured,
    isBestSeller: !!payload.isBestSeller,
    isNewArrival: !!payload.isNewArrival,
    isPublished: payload.isPublished !== undefined ? !!payload.isPublished : true,
    images: (payload.images || []).map((url) => ({ imageUrl: url })),
    variants: (payload.variants || []).map((v) => ({
      ...(v.variantId ? { variantId: v.variantId } : {}),
      size: v.size,
      colour: v.colour,
      colourHex: v.colourHex || null,
      sku: v.sku,
      price: Number(v.price),
      costPrice: v.costPrice === '' || v.costPrice == null ? null : Number(v.costPrice),
      stockQty: Number(v.stockQty),
    })),
  });
  const toLocalProduct = (payload, id) => {
    const variants = (payload.variants || []).map((v, i) => ({
      id: v.variantId || `${id}-${i}`,
      size: v.size, colour: v.colour, hex: v.colourHex || '#111111',
      sku: v.sku, price: Number(v.price), stock: Number(v.stockQty),
    }));
    return {
      id, name: payload.name, slug: payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      category: payload.categoryName || '', categoryName: payload.categoryName || '',
      price: Number(payload.basePrice),
      originalPrice: payload.originalPrice === '' || payload.originalPrice == null ? null : Number(payload.originalPrice),
      costPrice: payload.costPrice === '' || payload.costPrice == null ? null : Number(payload.costPrice),
      rating: 0, reviews: 0, description: payload.description || '',
      images: payload.images || [], featured: !!payload.isFeatured,
      bestseller: !!payload.isBestSeller, isNew: !!payload.isNewArrival,
      stock: variants.reduce((s, v) => s + v.stock, 0), variants, _detailLoaded: true,
    };
  };

  const adminCreateProduct = useCallback(async (payload) => {
    if (apiModeRef.current) {
      try {
        await productsApi.create(toApiProduct(payload));
        await refreshProducts();
        toast('Product created.');
        return { ok: true };
      } catch (e) { return { ok: false, message: apiErrorMessage(e) }; }
    }
    const id = `local-${Date.now()}`;
    setProducts((prev) => [...prev, toLocalProduct(payload, id)]);
    toast('Product created on this device (demo mode).');
    return { ok: true };
  }, [toast, refreshProducts]);

  const adminUpdateProduct = useCallback(async (id, payload) => {
    if (apiModeRef.current) {
      try {
        await productsApi.update(id, toApiProduct(payload));
        await refreshProducts();
        toast('Product updated.');
        return { ok: true };
      } catch (e) { return { ok: false, message: apiErrorMessage(e) }; }
    }
    setProducts((prev) => prev.map((p) => (String(p.id) === String(id)
      ? { ...toLocalProduct(payload, id), rating: p.rating, reviews: p.reviews }
      : p)));
    toast('Product updated on this device (demo mode).');
    return { ok: true };
  }, [toast, refreshProducts]);

  const adminDeleteProduct = useCallback(async (id) => {
    if (apiModeRef.current) {
      try {
        await productsApi.remove(id); // backend unpublishes (soft-delete)
        await refreshProducts();
        toast('Product unpublished.');
        return { ok: true };
      } catch (e) { return { ok: false, message: apiErrorMessage(e) }; }
    }
    setProducts((prev) => prev.filter((p) => String(p.id) !== String(id)));
    toast('Product removed on this device (demo mode).');
    return { ok: true };
  }, [toast, refreshProducts]);

  // --- Server cart / wishlist / orders / addresses ------------------------
  const applyServerCart = useCallback((data) => {
    const lines = (data?.items || []).map(mapCartLine);
    setCart(lines);
    // Make sure the products behind these lines have variants loaded, so
    // the Cart page can resolve names/prices from the catalogue.
    const ids = [...new Set(lines.map((l) => l.productId))];
    ids.forEach((id) => { ensureProductDetail(id); });
  }, [ensureProductDetail]);

  const fetchCart = useCallback(async () => {
    if (!apiModeRef.current) return;
    try {
      const res = await cartApi.get();
      applyServerCart(res.data);
    } catch { /* stays on the local cart; the error is shown where it matters */ }
  }, [applyServerCart]);

  const fetchWishlist = useCallback(async () => {
    if (!apiModeRef.current) return;
    try {
      const res = await wishlistApi.get();
      setWishlist((res.data || []).map((r) => r.ProductId));
    } catch { /* stays local */ }
  }, []);

  const fetchOrders = useCallback(async (userOverride) => {
    if (!apiModeRef.current) return;
    try {
      // The caller passes the just-logged-in user; localStorage lags setUser
      // by a render, so falling back to it here would mis-detect staff.
      const me = userOverride || load('ff-user', null);
      const isStaff = me && me.role !== 'Customer';
      const res = isStaff
        ? await ordersApi.list({ limit: 20 })
        : await ordersApi.mine({ limit: 20 });
      const rows = res.data || [];
      // The list rows carry no items/history; enrich (capped at 20) so the
      // account tracking timeline and the admin best-sellers keep working.
      const details = await Promise.allSettled(rows.slice(0, 20).map((o) => ordersApi.get(o.OrderId)));
      const enriched = rows.map((o) => {
        const d = details.find((x) => x.status === 'fulfilled' && x.value?.data?.OrderId === o.OrderId);
        return d ? mapOrder(d.value.data) : mapOrder(o);
      });
      setOrders(enriched);
    } catch { /* stays on the previous orders */ }
  }, []);

  const fetchAddresses = useCallback(async () => {
    if (!apiModeRef.current) return;
    try {
      const res = await authApi.listAddresses();
      setAddresses((res.data || []).map(mapAddress));
    } catch { /* stays local */ }
  }, []);

  const loadCustomerData = useCallback((u) => {
    if (!u) return;
    if (u.role === 'Customer') {
      fetchCart(); fetchWishlist(); fetchOrders(u); fetchAddresses();
    } else {
      fetchOrders(u);
    }
  }, [fetchCart, fetchWishlist, fetchOrders, fetchAddresses]);

  // --- Boot: probe the API, restore the session, load live data -----------
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    (async () => {
      let ok = false;
      try { await api.get('/health', { timeout: 3000 }); ok = true; } catch { ok = false; }
      apiModeRef.current = ok;
      setApiMode(ok);
      if (!ok) return; // demo mode: seed data is already in state
      refreshProducts();
      const token = localStorage.getItem(TOKEN_KEY);
      const storedUser = load('ff-user', null);
      if (token && storedUser) {
        try {
          const me = await authApi.me();
          const restored = {
            ...storedUser,
            role: me.data?.role || storedUser.role,
            customerId: me.data?.customerId ?? storedUser.customerId,
            userId: me.data?.userId ?? storedUser.userId,
          };
          setUser(restored);
          loadCustomerData(restored);
        } catch {
          localStorage.removeItem(TOKEN_KEY);
          setUser(null);
        }
      } else if (token && !storedUser) {
        localStorage.removeItem(TOKEN_KEY);
      }
    })();
  }, [refreshProducts, loadCustomerData]);

  // --- Cart (keyed by variant; stock is checked before adding) ---
  const addToCart = useCallback(async (productId, variantId, qty = 1) => {
    if (apiModeRef.current && user?.role === 'Customer') {
      try {
        const res = await cartApi.add(Number(variantId), qty);
        applyServerCart(res.data);
        toast('Added to cart.');
      } catch (e) { toast(apiErrorMessage(e)); }
      return;
    }
    if (apiModeRef.current && user && user.role !== 'Customer') {
      toast('Staff accounts cannot shop. Log in as a customer.');
      return;
    }
    const product = getProduct(productId);
    const variant = getVariant(product, variantId);
    if (!product || !variant) return toast('That size/colour is not available.');
    if (variant.stock <= 0) return toast('Sorry, this size is out of stock.');
    setCart((c) => {
      const line = c.find((l) => String(l.variantId) === String(variantId));
      const current = line ? line.qty : 0;
      if (current + qty > variant.stock) { toast(`Only ${variant.stock} left in this size.`); return c; }
      toast(`${product.name} added to cart.`);
      return line
        ? c.map((l) => (String(l.variantId) === String(variantId) ? { ...l, qty: l.qty + qty } : l))
        : [...c, { productId: product.id, variantId, qty }];
    });
    if (apiModeRef.current && !user) toast('Saved on this device — log in at checkout to place the order.');
  }, [user, getProduct, getVariant, toast, applyServerCart]);

  const updateQty = useCallback(async (variantId, qty) => {
    if (apiModeRef.current && user?.role === 'Customer') {
      const line = cart.find((l) => String(l.variantId) === String(variantId));
      if (!line?.cartItemId) return;
      if (qty <= 0) {
        try { const res = await cartApi.remove(line.cartItemId); applyServerCart(res.data); } catch (e) { toast(apiErrorMessage(e)); }
        return;
      }
      try {
        const res = await cartApi.updateQty(line.cartItemId, qty);
        applyServerCart(res.data);
      } catch (e) { toast(apiErrorMessage(e)); }
      return;
    }
    setCart((c) => (qty <= 0 ? c.filter((l) => String(l.variantId) !== String(variantId)) : c.map((l) => (String(l.variantId) === String(variantId) ? { ...l, qty } : l))));
  }, [cart, user, toast, applyServerCart]);

  const removeFromCart = useCallback(async (variantId) => {
    if (apiModeRef.current && user?.role === 'Customer') {
      const line = cart.find((l) => String(l.variantId) === String(variantId));
      if (line?.cartItemId) {
        try { const res = await cartApi.remove(line.cartItemId); applyServerCart(res.data); } catch (e) { toast(apiErrorMessage(e)); }
        return;
      }
    }
    setCart((c) => c.filter((l) => String(l.variantId) !== String(variantId)));
  }, [cart, user, toast, applyServerCart]);

  const clearCart = useCallback(async () => {
    if (apiModeRef.current && user?.role === 'Customer') {
      try { await cartApi.clear(); } catch { /* local clear still runs */ }
    }
    setCart([]); setCoupon(null);
  }, [user]);

  // --- Wishlist ---
  const toggleWishlist = useCallback(async (productId) => {
    if (apiModeRef.current && user?.role === 'Customer') {
      try {
        const res = await wishlistApi.toggle(productId);
        setWishlist((res.data || []).map((r) => r.ProductId));
        toast(res.wishlisted ? 'Saved to wishlist.' : 'Removed from wishlist.');
      } catch (e) { toast(apiErrorMessage(e)); }
      return;
    }
    if (apiModeRef.current && user && user.role !== 'Customer') {
      toast('Staff accounts do not have a wishlist.');
      return;
    }
    setWishlist((w) => {
      const exists = w.includes(productId);
      toast(exists ? 'Removed from wishlist.' : 'Saved to wishlist.');
      return exists ? w.filter((id) => id !== productId) : [...w, productId];
    });
  }, [user, toast]);

  // --- Auth: API login/register when the API is up, local demo otherwise ---
  const login = useCallback(async (email, password) => {
    if (apiModeRef.current) {
      try {
        const res = await authApi.login(email, password);
        const u = res.user;
        localStorage.setItem(TOKEN_KEY, res.token);
        const norm = { userId: u.userId, email: u.email, name: u.fullName, role: u.role, customerId: u.customerId ?? null };
        setUser(norm);
        toast(`Welcome back, ${norm.name}.`);
        loadCustomerData(norm);
        return { ok: true, user: norm };
      } catch (e) {
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    const localUsers = load('ff-local-users', []);
    const found = [...demoUsers, ...localUsers].find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    const override = localStorage.getItem(`ff-password-${email.trim().toLowerCase()}`);
    // Demo seed identities ship without passwords (any password works in
    // demo mode, sample data only); device-local registered accounts and
    // locally changed passwords are still checked properly.
    const okPassword = override || found?.password;
    if (!found || (okPassword && password !== okPassword)) return { ok: false, message: 'Invalid email or password.' };
    const norm = { email: found.email, name: found.name, role: found.role };
    setUser(norm);
    toast(`Welcome back, ${norm.name}.`);
    return { ok: true, user: norm };
  }, [toast, loadCustomerData]);

  const register = useCallback(async ({ fullName, email, phone, password }) => {
    if (apiModeRef.current) {
      try {
        const res = await authApi.register({ fullName, email, phone, password });
        const u = res.user; // register returns capital-key user
        localStorage.setItem(TOKEN_KEY, res.token);
        const norm = { userId: u.UserId, email: u.Email, name: fullName, role: u.RoleName, customerId: u.CustomerId ?? null };
        setUser(norm);
        toast('Account created. Welcome to FashionFlow!');
        loadCustomerData(norm);
        return { ok: true, user: norm };
      } catch (e) {
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    // Demo mode: a device-local account (no server to create it on).
    const localUsers = load('ff-local-users', []);
    const exists = [...demoUsers, ...localUsers].some((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (exists) return { ok: false, message: 'An account with this email already exists.' };
    const created = { email: email.trim(), name: fullName.trim(), role: 'Customer', password, phone: phone || '' };
    save('ff-local-users', [...localUsers, created]);
    const norm = { email: created.email, name: created.name, role: 'Customer' };
    setUser(norm);
    toast('Account created on this device (demo mode — start the API for a real account).');
    return { ok: true, user: norm };
  }, [toast, loadCustomerData]);

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY);
    setUser(null);
    setAddresses([]);
    setOrders(apiModeRef.current ? [] : seedOrders);
    toast('Logged out.');
  }, [toast]);

  const changePassword = useCallback(async (currentPassword, newPassword) => {
    if (apiModeRef.current) {
      try {
        await authApi.changePassword(currentPassword, newPassword);
        return { ok: true, message: 'Password changed successfully.' };
      } catch (e) {
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    const stored = localStorage.getItem(`ff-password-${user?.email?.toLowerCase()}`);
    const localUsers = load('ff-local-users', []);
    const found = [...demoUsers, ...localUsers].find((u) => u.email.toLowerCase() === user?.email?.toLowerCase());
    const expected = stored || found?.password;
    if (expected && currentPassword !== expected) {
      return { ok: false, message: 'Current password is incorrect.' };
    }
    localStorage.setItem(`ff-password-${user.email.toLowerCase()}`, newPassword);
    return { ok: true, message: 'Password changed successfully.' };
  }, [user]);

  const updateProfile = useCallback(async ({ name, phone }) => {
    if (apiModeRef.current) {
      try {
        const res = await authApi.updateProfile({ fullName: name, phone });
        const updated = { ...user, name: res.data?.fullName || name, phone: res.data?.phone ?? phone };
        setUser(updated);
        return { ok: true, message: 'Profile updated.' };
      } catch (e) {
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    setUser((u) => (u ? { ...u, name, phone } : u));
    return { ok: true, message: 'Profile updated.' };
  }, [user]);

  // --- Addresses (API when up, device-local in demo mode) ---
  const addAddress = useCallback(async (address) => {
    if (apiModeRef.current) {
      try {
        const res = await authApi.createAddress(toApiAddress(address));
        setAddresses((a) => [...a, mapAddress(res.data)]);
        return { ok: true, message: 'Address added.' };
      } catch (e) { return { ok: false, message: apiErrorMessage(e) }; }
    }
    const created = { ...address, id: Date.now(), isDefault: !!address.isDefault };
    setAddresses((a) => (created.isDefault ? [...a.map((x) => ({ ...x, isDefault: false })), created] : [...a, created]));
    return { ok: true, message: 'Address added.' };
  }, []);

  const updateAddress = useCallback(async (id, address) => {
    if (apiModeRef.current) {
      try {
        const res = await authApi.updateAddress(id, toApiAddress(address));
        setAddresses((a) => a.map((x) => (String(x.id) === String(id) ? mapAddress(res.data) : x)));
        return { ok: true, message: 'Address updated.' };
      } catch (e) { return { ok: false, message: apiErrorMessage(e) }; }
    }
    setAddresses((a) => a.map((x) => (String(x.id) === String(id)
      ? { ...address, id: x.id }
      : (address.isDefault ? { ...x, isDefault: false } : x))));
    return { ok: true, message: 'Address updated.' };
  }, []);

  const deleteAddress = useCallback(async (id) => {
    if (apiModeRef.current) {
      try {
        await authApi.deleteAddress(id);
        setAddresses((a) => a.filter((x) => String(x.id) !== String(id)));
        return { ok: true, message: 'Address deleted.' };
      } catch (e) { return { ok: false, message: apiErrorMessage(e) }; }
    }
    setAddresses((a) => a.filter((x) => String(x.id) !== String(id)));
    return { ok: true, message: 'Address deleted.' };
  }, []);

  const setDefaultAddress = useCallback(async (id) => {
    const found = addresses.find((x) => String(x.id) === String(id));
    if (!found) return { ok: false, message: 'Address not found.' };
    return updateAddress(id, { ...found, isDefault: true });
  }, [addresses, updateAddress]);

  // --- Coupons ---
  // Returns { ok, message }. In API mode the coupon is validated server-side
  // against the real cart subtotal; checkout recomputes the discount anyway.
  const applyCoupon = useCallback(async (code) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return { ok: false, message: 'Enter a coupon code.' };
    if (apiModeRef.current) {
      if (!user || user.role !== 'Customer') {
        return { ok: false, message: 'Log in as a customer to use a coupon.' };
      }
      try {
        const res = await couponsApi.validate(clean);
        const d = res.data;
        setCoupon({
          code: d.code, type: d.discountType, value: Number(d.discountValue),
          minOrder: Number(d.minimumOrderAmount),
          maxDiscount: d.maxDiscountAmount != null ? Number(d.maxDiscountAmount) : null,
        });
        return { ok: true, message: `Coupon ${d.code} applied — you save Rs ${Number(d.discountAmount).toLocaleString()}.` };
      } catch (e) {
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    const found = coupons.find((c) => c.code === clean);
    if (!found) return { ok: false, message: 'Invalid coupon code.' };
    const subtotal = cart.reduce((s, l) => {
      const p = getProduct(l.productId); const v = getVariant(p, l.variantId);
      return s + (v ? v.price * l.qty : (l.price || 0) * l.qty);
    }, 0);
    if (subtotal < found.minOrder) return { ok: false, message: `This coupon needs a minimum order of Rs ${found.minOrder.toLocaleString()}.` };
    setCoupon(found);
    return { ok: true, message: `Coupon ${found.code} applied.` };
  }, [cart, user, getProduct, getVariant]);
  const removeCoupon = useCallback(() => setCoupon(null), []);

  // --- Totals (display only — the server recomputes these at checkout) ---
  const totals = useMemo(() => {
    const linePrice = (l) => {
      if (l.price != null) return Number(l.price);
      const v = getVariant(getProduct(l.productId), l.variantId);
      return v ? v.price : 0;
    };
    const subtotal = cart.reduce((s, l) => s + linePrice(l) * l.qty, 0);
    let discount = 0;
    if (coupon) {
      discount = coupon.type === 'Percentage' ? (subtotal * coupon.value) / 100 : coupon.value;
      if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
      discount = Math.min(discount, subtotal);
    }
    const afterDiscount = subtotal - discount;
    const delivery = afterDiscount === 0 || afterDiscount >= storeSettings.freeDeliveryThreshold ? 0 : storeSettings.deliveryCharge;
    return { subtotal, discount, delivery, total: afterDiscount + delivery };
  }, [cart, coupon, getProduct, getVariant]);

  // --- Checkout: POST /api/orders with an idempotency key (API mode) -------
  // Returns { order } on success or { error } on failure. The caller
  // (Checkout page) shows the error; nothing is ever faked as placed.
  const placeOrder = useCallback(async (details) => {
    if (cart.length === 0) return { error: 'Your cart is empty.' };
    if (apiModeRef.current) {
      if (!user || user.role !== 'Customer') {
        return { error: 'Please log in as a customer to place an order.' };
      }
      const key = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : `ff-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      try {
        const res = await ordersApi.create({
          items: cart.map((l) => ({ variantId: Number(l.variantId), quantity: l.qty })),
          paymentMethod: details.paymentMethod,
          shippingName: details.name,
          shippingPhone: details.phone,
          shippingAddress: details.address,
          shippingCity: details.city,
          shippingPostalCode: details.postalCode || undefined,
          couponCode: coupon?.code,
          addressId: details.addressId || undefined,
        }, key);
        const order = mapOrder(res.data);
        setOrders((o) => [order, ...o.filter((x) => x.id !== order.id)]);
        setCart([]); setCoupon(null);
        refreshProducts(); // stock changed on the server
        return { order };
      } catch (e) {
        return { error: apiErrorMessage(e) };
      }
    }
    // Demo mode: local order, stock decremented once (mirrors the backend).
    const items = cart.map((l) => {
      const p = getProduct(l.productId); const v = getVariant(p, l.variantId);
      return { productId: p.id, name: p.name, size: v.size, colour: v.colour, price: v.price, cost: p.costPrice, qty: l.qty };
    });
    const number = `FF-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const order = {
      id: Date.now(), number, customer: details.name, city: details.city,
      total: totals.total, status: 'Pending', payment: details.paymentMethod,
      paymentStatus: details.paymentMethod === 'COD' ? 'Pending' : 'Paid',
      date: new Date().toISOString().slice(0, 10), items, history: [{ status: 'Pending', from: null, date: new Date().toISOString().slice(0, 19).replace('T', ' '), by: null, notes: null }],
    };
    setProducts((ps) => ps.map((p) => ({
      ...p,
      variants: p.variants.map((v) => {
        const line = cart.find((l) => String(l.variantId) === String(v.id));
        return line ? { ...v, stock: Math.max(0, v.stock - line.qty) } : v;
      }),
    })));
    setOrders((o) => [order, ...o]);
    setCart([]); setCoupon(null);
    return { order };
  }, [cart, totals, coupon, user, getProduct, getVariant, refreshProducts]);

  // --- Order status change (admin staff / customer cancel) ---
  const updateOrderStatus = useCallback(async (orderId, newStatus) => {
    if (apiModeRef.current) {
      try {
        let res;
        if (newStatus === 'Cancelled' && user?.role === 'Customer') {
          res = await ordersApi.cancel(orderId); // owner: Pending/Confirmed only
        } else {
          res = await ordersApi.updateStatus(orderId, newStatus); // staff state machine
        }
        const updated = mapOrder(res.data);
        setOrders((os) => os.map((o) => (o.id === orderId ? updated : o)));
        refreshProducts();
        toast(`Order status updated to ${newStatus}.`);
        return true;
      } catch (e) {
        toast(apiErrorMessage(e));
        return false;
      }
    }
    setOrders((os) => os.map((o) => {
      if (o.id !== orderId) return o;
      if (newStatus === 'Cancelled' && o.status !== 'Cancelled') {
        setProducts((ps) => ps.map((p) => ({
          ...p,
          variants: p.variants.map((v) => {
            const item = o.items.find((it) => it.productId === p.id && it.size === v.size && it.colour === v.colour);
            return item ? { ...v, stock: v.stock + item.qty } : v;
          }),
        })));
      }
      return { ...o, status: newStatus };
    }));
    toast(`Order status updated to ${newStatus}.`);
    return true;
  }, [user, toast, refreshProducts]);

  // --- Reviews ---
  const hasPurchased = useCallback((productId) => (
    orders.some((o) => o.status === 'Delivered'
      && (o.items || []).some((it) => String(it.productId) === String(productId)))
  ), [orders]);

  const submitReview = useCallback(async (productId, review) => {
    if (apiModeRef.current) {
      if (!user || user.role !== 'Customer') {
        return { ok: false, message: 'Log in as a customer to leave a review.' };
      }
      try {
        const delivered = orders.find((o) => o.status === 'Delivered'
          && (o.items || []).some((it) => String(it.productId) === String(productId)));
        await reviewsApi.create({ productId, orderId: delivered?.id, ...review });
        return { ok: true, message: 'Review submitted — it will appear after approval.' };
      } catch (e) {
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    return { ok: true, message: 'Review saved on this device (demo mode).', demo: true };
  }, [user, orders]);

  // --- Return / refund (staff, Delivered only) --------------------------
  // API mode uses POST /api/orders/:id/return (the server restores stock
  // once and marks a Paid payment Refunded). Demo mode mirrors it locally.
  const returnOrder = useCallback(async (orderId, notes) => {
    if (apiModeRef.current) {
      try {
        const res = await ordersApi.returnOrder(orderId, notes);
        const updated = mapOrder(res.data);
        setOrders((os) => os.map((o) => (o.id === orderId ? updated : o)));
        refreshProducts();
        toast('Order returned — stock restored and payment refunded.');
        return { ok: true, order: updated };
      } catch (e) {
        toast(apiErrorMessage(e));
        return { ok: false, message: apiErrorMessage(e) };
      }
    }
    let done = false;
    setOrders((os) => os.map((o) => {
      if (o.id !== orderId || o.status !== 'Delivered') return o;
      done = true;
      return {
        ...o, status: 'Returned',
        paymentStatus: o.paymentStatus === 'Paid' ? 'Refunded' : o.paymentStatus,
        refundAmount: o.paymentStatus === 'Paid' ? o.total : 0,
      };
    }));
    if (!done) { toast('Only Delivered orders can be returned.'); return { ok: false }; }
    setProducts((ps) => ps.map((p) => ({
      ...p,
      variants: p.variants.map((v) => {
        const order = orders.find((o) => o.id === orderId);
        const item = order?.items.find((it) => it.productId === p.id && it.size === v.size && it.colour === v.colour);
        return item ? { ...v, stock: v.stock + item.qty } : v;
      }),
    })));
    toast('Order returned — stock restored and payment refunded (demo mode).');
    return { ok: true };
  }, [orders, refreshProducts, toast]);

  // Demo-mode stock adjustment (API mode uses POST /admin/inventory/adjust).
  // Returns the new stock, or null when the variant is not in local data.
  const adjustLocalVariantStock = useCallback((variantId, delta) => {
    let newStock = null;
    setProducts((ps) => ps.map((p) => ({
      ...p,
      variants: p.variants.map((v) => {
        if (String(v.id) !== String(variantId)) return v;
        newStock = Math.max(0, v.stock + delta);
        return { ...v, stock: newStock };
      }),
    })));
    return newStock;
  }, []);

  const subscribe = useCallback(async (email) => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, message: 'Please enter a valid email address.' };
    const clean = email.toLowerCase();
    if (subscribers.includes(clean)) return { ok: false, message: 'You are already subscribed.' };
    // API mode: store it server-side; if the API is unreachable, fall back
    // to the device-local list so the button never silently fails.
    if (apiModeRef.current) {
      try {
        const res = await newsletterApi.subscribe(clean);
        setSubscribers((s) => (s.includes(clean) ? s : [...s, clean]));
        return { ok: true, message: res.message || 'Thanks for subscribing!' };
      } catch (e) {
        setSubscribers((s) => [...s, clean]);
        return { ok: true, message: 'Subscribed on this device (API unreachable — saved locally).', demo: true };
      }
    }
    setSubscribers((s) => [...s, clean]);
    return { ok: true, message: 'Thanks for subscribing!' };
  }, [subscribers]);

  const value = {
    products, getProduct, getVariant, ensureProductDetail, refreshProducts, loadingProducts,
    adminCreateProduct, adminUpdateProduct, adminDeleteProduct,
    cart, addToCart, updateQty, removeFromCart, clearCart,
    wishlist, toggleWishlist, user, login, register, logout,
    changePassword, updateProfile,
    addresses, fetchAddresses, addAddress, updateAddress, deleteAddress, setDefaultAddress,
    orders, fetchOrders, placeOrder, updateOrderStatus, returnOrder, adjustLocalVariantStock, hasPurchased, submitReview,
    coupon, applyCoupon, removeCoupon, totals, toasts, toast, subscribe, subscribers,
    apiMode, apiConnected: apiMode === true,
  };
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
