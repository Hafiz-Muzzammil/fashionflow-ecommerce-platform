// Admin dashboard — Phase 4: wired to the real APIs when the backend is
// reachable (GET /api/admin/dashboard, /admin/products, /customers,
// /coupons, /categories, /admin/staff, /admin/settings). When the API is
// down, every tab falls back to the local demo data computed in the store
// — the fallback is labelled honestly, never presented as live data.
// Tabs are role-gated: each staff role only sees the modules it may use
// (Super Admin sees all). The backend enforces the same rules; hiding a
// tab here is UX, not the security boundary.
import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore } from '../context/StoreContext';
import InvoicePrint from '../components/Invoice.jsx';
import { formatPKR, storeSettings, coupons as seedCoupons, demoUsers } from '../data/products';
import { adminApi } from '../api/admin';
import { productsApi } from '../api/products';
import { customersApi } from '../api/customers';
import { couponsApi } from '../api/coupons';
import { ordersApi } from '../api/orders';
import { notificationsApi } from '../api/notifications';
import { Bell } from 'lucide-react';
import { apiErrorMessage } from '../api/client';

const NEXT_STATUS = { Pending: ['Confirmed', 'Cancelled'], Confirmed: ['Processing', 'Cancelled'], Processing: ['Shipped', 'Cancelled'], Shipped: ['Delivered'], Delivered: ['Returned'] };

const statusClass = (s) =>
  ({ Delivered: 'text-success', Pending: 'text-warning', Cancelled: 'text-error', Returned: 'text-error', Shipped: 'text-accent', Confirmed: 'text-accent', Processing: 'text-warning' }[s] || '');

// [tab key, label, roles allowed to see it]
const ALL_TABS = [
  ['dashboard', 'Dashboard', ['Super Admin', 'Store Manager', 'Inventory Manager', 'Order Manager', 'Customer Support']],
  ['orders', 'Orders', ['Super Admin', 'Store Manager', 'Order Manager', 'Customer Support']],
  ['products', 'Products & stock', ['Super Admin', 'Store Manager', 'Inventory Manager']],
  ['inventory', 'Inventory', ['Super Admin', 'Store Manager', 'Inventory Manager']],
  ['reports', 'Reports', ['Super Admin', 'Store Manager']],
  ['customers', 'Customers', ['Super Admin', 'Store Manager', 'Customer Support']],
  ['coupons', 'Coupons', ['Super Admin', 'Store Manager']],
  ['categories', 'Categories', ['Super Admin', 'Store Manager', 'Inventory Manager']],
  ['staff', 'Staff & roles', ['Super Admin']],
  ['settings', 'Settings', ['Super Admin', 'Store Manager']],
];
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'Free'];
const fmtDate = (d) => (d ? String(d).slice(0, 10) : '—');
// "5m ago" style label for the notification dropdown. CreatedAt is UTC
// (SYSUTCDATETIME); the API returns it without a zone suffix, so append Z
// when missing or the browser would read it as local time.
const timeAgo = (d) => {
  if (!d) return '';
  const iso = /Z$|[+-]\d{2}:?\d{2}$/.test(String(d)) ? String(d) : `${String(d).replace(' ', 'T')}Z`;
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
};
// Which admin tab a notification opens. There is no reviews tab yet, so
// review notifications land on the dashboard.
const NOTIF_TAB = { Order: 'orders', Payment: 'orders', Customer: 'customers', LowStock: 'inventory', Review: 'dashboard', System: 'dashboard' };
const slugifyName = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const emptyProductForm = () => ({
  name: '', categoryId: '', categoryName: '', brand: 'FashionFlow', basePrice: '',
  originalPrice: '', costPrice: '', description: '', isFeatured: false,
  isBestSeller: false, isNewArrival: false, isPublished: true, images: [],
  variants: [{ size: 'M', colour: 'Black', colourHex: '#111111', sku: '', price: '', costPrice: '', stockQty: '10' }],
});
const emptyCouponForm = () => ({
  code: '', discountType: 'Percentage', discountValue: '', minimumOrderAmount: '0',
  maxDiscountAmount: '', usageLimit: '', validFrom: new Date().toISOString().slice(0, 10),
  validTo: '', isActive: true,
});

export default function Admin() {
  const {
    user, orders, products, updateOrderStatus, returnOrder, adjustLocalVariantStock,
    subscribers, apiMode, toast, changePassword,
    adminCreateProduct, adminUpdateProduct, adminDeleteProduct, refreshProducts, ensureProductDetail,
  } = useStore();
  const [tab, setTab] = useState('dashboard');
  const [statusFilter, setStatusFilter] = useState('All');

  // --- API-backed state (null = not loaded yet) ---
  const [dash, setDash] = useState(null);
  const [dashError, setDashError] = useState('');
  const [adminProducts, setAdminProducts] = useState(null);
  const [categories, setCategories] = useState(null);
  const [apiCustomers, setApiCustomers] = useState(null);
  const [custSearch, setCustSearch] = useState('');
  const [custDetail, setCustDetail] = useState(null);
  const [apiCoupons, setApiCoupons] = useState(null);
  const [localCoupons, setLocalCoupons] = useState(() => seedCoupons.map((c, i) => ({
    CouponId: i + 1, Code: c.code, DiscountType: c.type, DiscountValue: c.value,
    MinimumOrderAmount: c.minOrder, MaxDiscountAmount: c.maxDiscount, UsageLimit: null,
    UsageCount: 0, ValidFrom: null, ValidTo: null, IsActive: true,
  })));
  const [staffList, setStaffList] = useState(null);
  const [settingsForm, setSettingsForm] = useState(null);
  const [settingsSaved, setSettingsSaved] = useState(false);
  const [orderSearch, setOrderSearch] = useState('');
  const [searchedOrders, setSearchedOrders] = useState(null);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [orderDetail, setOrderDetail] = useState(null);
  const [orderDetailLoading, setOrderDetailLoading] = useState(false);
  const [returning, setReturning] = useState(false);

  // --- Admin notifications (bell) state ---
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifList, setNotifList] = useState(null); // null = not loaded yet
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifLoading, setNotifLoading] = useState(false);

  // --- Phase 5: inventory state ---
  const [invRows, setInvRows] = useState(null);
  const [invTx, setInvTx] = useState(null);
  const [invTxLoading, setInvTxLoading] = useState(false);
  const [adjForm, setAdjForm] = useState({ variantId: '', quantityChange: '', reason: '', type: 'Auto' });
  const [adjBusy, setAdjBusy] = useState(false);
  const [adjMsg, setAdjMsg] = useState('');
  // Demo-mode movement history (API mode loads the real ledger instead).
  const [demoTx, setDemoTx] = useState([]);

  // --- Phase 5: finance reports + newsletter state ---
  const [reportGroup, setReportGroup] = useState('daily');
  const [reportFrom, setReportFrom] = useState(() => new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [reportTo, setReportTo] = useState(() => new Date().toISOString().slice(0, 10));
  const [reportData, setReportData] = useState(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [reportError, setReportError] = useState('');
  const [newsletterList, setNewsletterList] = useState(null);

  // --- Password state: own password (every staff role) + staff reset ---
  const [showPwForm, setShowPwForm] = useState(false);
  const [pwForm, setPwForm] = useState({ current: '', next: '', confirm: '' });
  const [pwMsg, setPwMsg] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [resetTarget, setResetTarget] = useState(null); // staff row being reset
  const [resetForm, setResetForm] = useState({ next: '', confirm: '' });
  const [resetMsg, setResetMsg] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const submitOwnPassword = async (e) => {
    e.preventDefault();
    setPwMsg('');
    if (pwForm.next.length < 8) return setPwMsg('New password must be at least 8 characters.');
    if (pwForm.next !== pwForm.confirm) return setPwMsg('New password and confirmation do not match.');
    setPwBusy(true);
    const res = await changePassword(pwForm.current, pwForm.next);
    setPwBusy(false);
    if (!res.ok) return setPwMsg(res.message || 'Could not change password.');
    setPwForm({ current: '', next: '', confirm: '' });
    setPwMsg('Password changed successfully. Use the new password next time you log in.');
    toast('Your password has been changed.');
  };

  const submitStaffReset = async (e) => {
    e.preventDefault();
    setResetMsg('');
    if (!resetTarget) return;
    if (resetForm.next.length < 8) return setResetMsg('New password must be at least 8 characters.');
    if (resetForm.next !== resetForm.confirm) return setResetMsg('New password and confirmation do not match.');
    setResetBusy(true);
    try {
      await adminApi.resetStaffPassword(resetTarget.UserId, resetForm.next);
      const who = resetTarget.FullName || resetTarget.Email;
      setResetTarget(null);
      setResetForm({ next: '', confirm: '' });
      setResetMsg(`Password updated for ${who}. Share it with that staff member only.`);
      toast(`Password updated for ${who}.`);
    } catch (err) {
      setResetMsg(apiErrorMessage(err));
    } finally {
      setResetBusy(false);
    }
  };

  // Demo mode has no IsPublished flag on local products, so unpublished
  // ids are tracked here (API mode uses the real flag instead).
  const [demoUnpublished, setDemoUnpublished] = useState(new Set());
  // --- Product form state ---
  const [showProductForm, setShowProductForm] = useState(false);
  const [editingProductId, setEditingProductId] = useState(null);
  const [productForm, setProductForm] = useState(emptyProductForm());
  const [productFormError, setProductFormError] = useState('');
  const [productSaving, setProductSaving] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);

  // --- Category / coupon form state ---
  const [categoryForm, setCategoryForm] = useState({ name: '', description: '', parentCategoryId: '' });
  const [couponForm, setCouponForm] = useState(emptyCouponForm());
  const [editingCouponId, setEditingCouponId] = useState(null);
  const [saving, setSaving] = useState(false);

  const role = user?.role || '';
  const visibleTabs = ALL_TABS.filter(([, , roles]) => roles.includes(role));
  const activeTab = visibleTabs.some(([k]) => k === tab) ? tab : (visibleTabs[0]?.[0] || 'dashboard');
  const canManageOrders = ['Super Admin', 'Store Manager', 'Order Manager'].includes(role);
  const canDeleteProduct = ['Super Admin', 'Store Manager'].includes(role);

  // --- Loaders (API mode only; demo mode reads the store directly) ---
  const loadDashboard = async () => {
    try {
      const body = await adminApi.dashboard();
      setDash(body.data || body);
      setDashError('');
    } catch (e) { setDashError(apiErrorMessage(e)); setDash(null); }
  };
  const loadAdminProducts = async () => {
    try {
      const body = await adminApi.listProducts({ limit: 50 });
      setAdminProducts(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const loadCategories = async () => {
    try {
      const body = await productsApi.categories();
      setCategories((body.data || []).map((c) => ({ id: c.CategoryId, name: c.Name, slug: c.Slug, productCount: c.ProductCount })));
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const loadCustomers = async (q = '') => {
    try {
      const body = await customersApi.list(q ? { q, limit: 50 } : { limit: 50 });
      setApiCustomers(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const loadCoupons = async () => {
    try {
      const body = await couponsApi.list({ limit: 50 });
      setApiCoupons(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const loadStaff = async () => {
    try {
      const body = await adminApi.staff();
      setStaffList(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const loadSettings = async () => {
    try {
      const body = await adminApi.settings();
      const s = body.data || body;
      setSettingsForm({
        store_name: s.store_name || 'FashionFlow', store_email: s.store_email || '',
        store_phone: s.store_phone || '', store_address: s.store_address || '',
        currency: s.currency || 'PKR', delivery_charge: s.delivery_charge ?? '200',
        free_delivery_threshold: s.free_delivery_threshold ?? '5000',
        tax_rate: s.tax_rate ?? '0', cod_enabled: s.cod_enabled !== '0',
        online_payment_enabled: s.online_payment_enabled === '1',
        return_days: s.return_days ?? '7',
        facebook_url: s.facebook_url || '', instagram_url: s.instagram_url || '',
        return_policy: s.return_policy || '', shipping_policy: s.shipping_policy || '',
        privacy_policy: s.privacy_policy || '',
      });
    } catch (e) { toast(apiErrorMessage(e)); }
  };

  // --- Phase 5 loaders: inventory, reports, newsletter ------------------
  const loadInventory = async () => {
    if (!apiMode) {
      setInvRows(products.flatMap((p) => p.variants.map((v) => ({
        VariantId: v.id, SKU: v.sku, Size: v.size, Colour: v.colour,
        StockQty: v.stock, LowStockThreshold: 5, ProductName: p.name,
      }))));
      return;
    }
    try {
      const body = await adminApi.inventory();
      setInvRows(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const loadInvTx = async () => {
    if (!apiMode) return; // demo mode uses the local demoTx list
    setInvTxLoading(true);
    try {
      const body = await adminApi.inventoryTransactions({ limit: 50 });
      setInvTx(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
    setInvTxLoading(false);
  };
  const loadReport = async () => {
    if (!reportFrom || !reportTo || reportFrom > reportTo) {
      setReportError('Choose a valid date range (from date must be before the to date).');
      return;
    }
    setReportError('');
    setReportLoading(true);
    if (!apiMode) {
      setReportData(demoReport(reportGroup, reportFrom, reportTo));
      setReportLoading(false);
      return;
    }
    try {
      const body = await adminApi.salesReport({ group: reportGroup, from: reportFrom, to: reportTo });
      setReportData(body.data || body);
    } catch (e) { setReportError(apiErrorMessage(e)); }
    setReportLoading(false);
  };
  const loadNewsletterList = async () => {
    if (!apiMode) { setNewsletterList(null); return; }
    try {
      const body = await adminApi.newsletter({ limit: 50 });
      setNewsletterList(body.data || []);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  // Demo-mode report computed from the local orders (same definitions as
  // the server: revenue = non-cancelled; profit only from known costs).
  const demoReport = (group, from, to) => {
    const inRange = orders.filter((o) => o.date >= from && o.date <= to);
    const live = inRange.filter((o) => o.status !== 'Cancelled' && o.status !== 'Returned');
    const delivered = inRange.filter((o) => o.status === 'Delivered');
    const profitLines = delivered.flatMap((o) => o.items);
    const unknownCost = profitLines.some((it) => it.cost == null);
    const profit = profitLines.reduce((s, it) => s + ((it.price - (it.cost || 0)) * it.qty), 0);
    const byMethod = {};
    live.forEach((o) => {
      byMethod[o.payment] = byMethod[o.payment] || { paymentMethod: o.payment, orders: 0, revenue: 0 };
      byMethod[o.payment].orders += 1;
      byMethod[o.payment].revenue += o.total;
    });
    const byProduct = {};
    live.flatMap((o) => o.items).forEach((it) => {
      byProduct[it.name] = byProduct[it.name] || { Name: it.name, unitsSold: 0, revenue: 0 };
      byProduct[it.name].unitsSold += it.qty;
      byProduct[it.name].revenue += it.price * it.qty;
    });
    const periodKey = (d) => {
      if (group === 'monthly') return d.slice(0, 7);
      if (group === 'weekly') {
        const dt = new Date(`${d}T00:00:00`);
        const day = (dt.getDay() + 6) % 7; // Monday = 0
        const monday = new Date(dt); monday.setDate(dt.getDate() - day);
        return `Week of ${monday.toISOString().slice(0, 10)}`;
      }
      return d;
    };
    const byPeriod = {};
    inRange.forEach((o) => {
      const k = periodKey(o.date);
      byPeriod[k] = byPeriod[k] || { period: k, orders: 0, grossRevenue: 0, discounts: 0, deliveryCharges: 0, refunds: 0 };
      byPeriod[k].orders += 1;
      if (o.status !== 'Cancelled' && o.status !== 'Returned') {
        byPeriod[k].grossRevenue += o.total;
        byPeriod[k].discounts += o.discount || 0;
        byPeriod[k].deliveryCharges += o.delivery || 0;
      }
      if (o.status === 'Returned') byPeriod[k].refunds += o.total;
    });
    return {
      group, from, to,
      summary: {
        orders: inRange.length,
        grossRevenue: live.reduce((s, o) => s + o.total, 0),
        discounts: live.reduce((s, o) => s + (o.discount || 0), 0),
        deliveryCharges: live.reduce((s, o) => s + (o.delivery || 0), 0),
        refunds: inRange.filter((o) => o.status === 'Returned').reduce((s, o) => s + o.total, 0),
        deliveredRevenue: delivered.reduce((s, o) => s + o.total, 0),
        estimatedGrossProfit: profit,
        profitIncomplete: unknownCost,
        paymentMethodBreakdown: Object.values(byMethod),
        topProducts: Object.values(byProduct).sort((a, b) => b.unitsSold - a.unitsSold).slice(0, 5),
      },
      rows: Object.values(byPeriod).sort((a, b) => (a.period < b.period ? -1 : 1)),
    };
  };
  const exportReportCsv = async () => {
    if (!reportFrom || !reportTo || reportFrom > reportTo) { toast('Choose a valid date range first.'); return; }
    if (apiMode) {
      try {
        const blob = await adminApi.exportCsv({ from: reportFrom, to: reportTo });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `fashionflow-orders-${reportFrom}-to-${reportTo}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        toast('CSV report downloaded.');
      } catch (e) { toast(apiErrorMessage(e)); }
      return;
    }
    // Demo mode: build the same per-order CSV locally.
    const header = ['OrderNumber', 'Date', 'Customer', 'OrderStatus', 'PaymentMethod', 'PaymentStatus', 'Subtotal', 'Discount', 'DeliveryCharge', 'Total'];
    const esc = (v) => { const t = v == null ? '' : String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const lines = [header.join(',')];
    orders.filter((o) => o.date >= reportFrom && o.date <= reportTo).forEach((o) => {
      lines.push([o.number, o.date, o.customer, o.status, o.payment, o.paymentStatus, o.subtotal || '', o.discount || 0, o.delivery || 0, o.total].map(esc).join(','));
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fashionflow-orders-${reportFrom}-to-${reportTo}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast('CSV report downloaded (demo mode — sample data).');
  };

  // --- Notifications bell: poll the unread count every 30s (API mode
  // only; in demo mode the bell is disabled and shows no invented data).
  // Poll failures are silent — no toast spam every 30 seconds.
  useEffect(() => {
    if (!apiMode || !user || user.role === 'Customer') return undefined;
    let alive = true;
    const poll = async () => {
      try {
        const body = await notificationsApi.unreadCount();
        if (alive) setUnreadCount(Number(body.data?.unread) || 0);
      } catch { /* backend briefly unreachable — keep the last count */ }
    };
    poll();
    const timer = setInterval(poll, 30000);
    return () => { alive = false; clearInterval(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiMode, user?.role]);

  const toggleNotifications = async () => {
    if (!apiMode) return;
    const opening = !notifOpen;
    setNotifOpen(opening);
    if (!opening) return;
    setNotifLoading(true);
    try {
      const [body, countBody] = await Promise.all([notificationsApi.list(), notificationsApi.unreadCount()]);
      setNotifList(body.data || []);
      setUnreadCount(Number(countBody.data?.unread) || 0);
    } catch (e) { toast(apiErrorMessage(e)); }
    setNotifLoading(false);
  };

  const markAllNotificationsRead = async () => {
    try {
      await notificationsApi.markAllRead();
      setNotifList((rows) => (rows || []).map((n) => ({ ...n, IsRead: true })));
      setUnreadCount(0);
    } catch (e) { toast(apiErrorMessage(e)); }
  };

  const openNotification = async (n) => {
    setNotifOpen(false);
    if (!n.IsRead) {
      // Optimistic: update the UI now, persist in the background.
      setNotifList((rows) => (rows || []).map((r) => (r.NotificationId === n.NotificationId ? { ...r, IsRead: true } : r)));
      setUnreadCount((c) => Math.max(0, c - 1));
      notificationsApi.markRead(n.NotificationId).catch(() => {});
    }
    const target = NOTIF_TAB[n.Type] || 'dashboard';
    setTab(visibleTabs.some(([k]) => k === target) ? target : 'dashboard');
    setSelectedOrder(null); setOrderDetail(null); setCustDetail(null);
  };

  // Load the active tab's data whenever the tab (or API availability) changes.
  useEffect(() => {
    if (!apiMode) return;
    if (activeTab === 'dashboard') loadDashboard();
    if (activeTab === 'products') { loadAdminProducts(); loadCategories(); }
    if (activeTab === 'categories') loadCategories();
    if (activeTab === 'customers') loadCustomers();
    if (activeTab === 'coupons') loadCoupons();
    if (activeTab === 'staff') loadStaff();
    if (activeTab === 'settings') loadSettings();
    if (activeTab === 'inventory') { loadInventory(); loadInvTx(); }
    if (activeTab === 'reports') { loadReport(); loadNewsletterList(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, apiMode]);

  // --- Demo-mode computed dashboard (Phase 1 logic, unchanged) ---
  const demoStats = useMemo(() => {
    const live = orders.filter((o) => o.status !== 'Cancelled');
    const revenue = live.reduce((s, o) => s + o.total, 0);
    const cost = live.flatMap((o) => o.items).reduce((s, it) => s + (it.cost || 0) * it.qty, 0);
    const today = new Date().toISOString().slice(0, 10);
    const thisMonth = today.slice(0, 7);
    const lowStock = products.flatMap((p) => p.variants.filter((v) => v.stock > 0 && v.stock <= 5).map((v) => ({ product: p.name, ...v })));
    const outStock = products.flatMap((p) => p.variants.filter((v) => v.stock === 0).map((v) => ({ product: p.name, ...v })));
    const byDay = {};
    live.forEach((o) => { byDay[o.date] = (byDay[o.date] || 0) + o.total; });
    const chart = Object.entries(byDay).sort().map(([date, total]) => ({ date: date.slice(5), total }));
    const best = {};
    live.flatMap((o) => o.items).forEach((it) => { best[it.name] = (best[it.name] || 0) + it.qty; });
    const bestSellers = Object.entries(best).sort((a, b) => b[1] - a[1]).slice(0, 5);
    return {
      revenue, orders: orders.length, customers: new Set(orders.map((o) => o.customer)).size,
      products: products.length, pending: orders.filter((o) => o.status === 'Pending').length,
      delivered: orders.filter((o) => o.status === 'Delivered').length,
      todaySales: live.filter((o) => o.date === today).reduce((s, o) => s + o.total, 0),
      monthSales: live.filter((o) => o.date.startsWith(thisMonth)).reduce((s, o) => s + o.total, 0),
      profit: revenue - cost, lowStock, outStock, chart, bestSellers,
    };
  }, [orders, products]);

  // Dashboard view-model: API data when available, demo computation otherwise.
  const dashView = useMemo(() => {
    if (apiMode && dash) {
      return {
        source: 'api',
        cards: [
          ['Total revenue', formatPKR(dash.totalRevenue)], ['Total orders', dash.totalOrders],
          ['Customers', dash.totalCustomers], ['Products', dash.totalProducts],
          ['Pending orders', dash.pendingOrders], ['Delivered', dash.completedOrders],
          ["Today's sales", formatPKR(dash.todaySales)], ['This month', formatPKR(dash.monthlySales)],
        ],
        chart: (dash.revenueByDay || []).map((r) => ({ date: String(r.day).slice(5), total: r.revenue })),
        chartTitle: 'Revenue — last 30 days',
        bestSellers: (dash.bestSellers || []).map((b) => [b.Name, b.unitsSold]),
        lowStock: (dash.lowStock || []).filter((v) => Number(v.StockQty) > 0)
          .map((v) => ({ key: v.VariantId, text: `${v.ProductName} · ${v.Size}/${v.Colour} — ${v.StockQty} left`, out: false })),
        outStock: (dash.lowStock || []).filter((v) => Number(v.StockQty) === 0)
          .map((v) => ({ key: v.VariantId, text: `${v.ProductName} · ${v.Size}/${v.Colour} — out of stock`, out: true })),
        recentOrders: (dash.recentOrders || []).map((o) => ({
          number: o.OrderNumber, customer: o.CustomerName, total: o.TotalAmount,
          status: o.OrderStatus, date: fmtDate(o.CreatedAt),
        })),
      };
    }
    return {
      source: 'demo',
      cards: [
        ['Total revenue', formatPKR(demoStats.revenue)], ['Total orders', demoStats.orders],
        ['Customers', demoStats.customers], ['Products', demoStats.products],
        ['Pending orders', demoStats.pending], ['Delivered', demoStats.delivered],
        ["Today's sales", formatPKR(demoStats.todaySales)], ['This month', formatPKR(demoStats.monthSales)],
        ['Est. gross profit', formatPKR(demoStats.profit)],
      ],
      chart: demoStats.chart,
      chartTitle: 'Revenue by day',
      bestSellers: demoStats.bestSellers,
      lowStock: demoStats.lowStock.map((v) => ({ key: v.id, text: `${v.product} · ${v.size}/${v.colour} — ${v.stock} left`, out: false })),
      outStock: demoStats.outStock.map((v) => ({ key: v.id, text: `${v.product} · ${v.size}/${v.colour} — out of stock`, out: true })),
      recentOrders: orders.slice(0, 5).map((o) => ({ number: o.number, customer: o.customer, total: o.total, status: o.status, date: o.date })),
    };
  }, [apiMode, dash, demoStats, orders]);

  const demoCustomers = useMemo(() => {
    const map = {};
    orders.forEach((o) => {
      map[o.customer] = map[o.customer] || { name: o.customer, orders: 0, spent: 0, city: o.city };
      map[o.customer].orders += 1;
      map[o.customer].spent += o.status === 'Cancelled' ? 0 : o.total;
    });
    return Object.values(map);
  }, [orders]);

  const categoryOptions = useMemo(() => {
    if (categories) return categories;
    const seen = new Map();
    products.forEach((p) => {
      const name = p.categoryName || p.category;
      if (name && !seen.has(name)) seen.set(name, { id: name, name, slug: name });
    });
    return [...seen.values()];
  }, [categories, products]);

  const shownOrders = useMemo(() => {
    const base = searchedOrders || orders;
    return statusFilter === 'All' ? base : base.filter((o) => o.status === statusFilter);
  }, [orders, searchedOrders, statusFilter]);

  const couponsShown = apiMode ? (apiCoupons || []) : localCoupons;
  const settings = settingsForm || {
    store_name: 'FashionFlow', store_email: '', store_phone: '', store_address: '',
    currency: storeSettings.currency || 'PKR', delivery_charge: String(storeSettings.deliveryCharge),
    free_delivery_threshold: String(storeSettings.freeDeliveryThreshold), tax_rate: '0',
    cod_enabled: true, online_payment_enabled: false, return_days: '7',
    facebook_url: '', instagram_url: '', return_policy: '', shipping_policy: '', privacy_policy: '',
  };

  // --- Orders: detail + status transitions -------------------------------
  const openOrderDetail = async (order) => {
    setSelectedOrder(order);
    setOrderDetail(null);
    if (!apiMode) return; // demo mode: the context order already has items/history
    setOrderDetailLoading(true);
    try {
      const body = await ordersApi.get(order.id);
      setOrderDetail(body.data || body);
    } catch (e) { toast(apiErrorMessage(e)); }
    setOrderDetailLoading(false);
  };
  const changeOrderStatus = async (order, nextStatus) => {
    const ok = await updateOrderStatus(order.id, nextStatus);
    if (ok) {
      if (apiMode) { loadDashboard(); openOrderDetail({ ...order, status: nextStatus }); }
      else setSelectedOrder((s) => (s && s.id === order.id ? { ...s, status: nextStatus } : s));
    }
  };
  // Return & refund for a Delivered order — uses POST /orders/:id/return
  // (not the generic status button): the server restores stock once and
  // marks a Paid payment Refunded for the full order total.
  const returnAndRefund = async (order) => {
    if (!window.confirm(`Return order ${order.number} and refund ${formatPKR(order.total)}? Stock will be restored.`)) return;
    setReturning(true);
    const res = await returnOrder(order.id, 'Returned by staff — refund issued');
    setReturning(false);
    if (res.ok) {
      toast(`Order returned — ${formatPKR(order.total)} refunded.`);
      if (apiMode) { loadDashboard(); openOrderDetail({ ...order, status: 'Returned' }); }
      else setSelectedOrder((s) => (s && s.id === order.id ? { ...s, status: 'Returned', paymentStatus: s.paymentStatus === 'Paid' ? 'Refunded' : s.paymentStatus, refundAmount: s.paymentStatus === 'Paid' ? s.total : 0 } : s));
    } else if (res.message) toast(res.message);
  };

  // --- Phase 5: inventory adjustment --------------------------------------
  const submitAdjustment = async () => {
    setAdjMsg('');
    const variantId = adjForm.variantId;
    const change = Number(adjForm.quantityChange);
    if (!variantId) { setAdjMsg('Choose a variant (product · size / colour) first.'); return; }
    if (!Number.isInteger(change) || change === 0) { setAdjMsg('Quantity change must be a whole number, not zero (use + to add stock, − to remove it).'); return; }
    if (adjForm.type === 'StockIn' && change < 0) { setAdjMsg('Stock-in needs a positive quantity.'); return; }
    if (adjForm.type === 'StockOut' && change > 0) { setAdjMsg('Stock-out needs a negative quantity.'); return; }
    const type = adjForm.type === 'Auto' ? (change > 0 ? 'StockIn' : 'StockOut') : adjForm.type;
    setAdjBusy(true);
    if (apiMode) {
      try {
        const body = await adminApi.adjustInventory({
          variantId: Number(variantId), quantityChange: change,
          reason: adjForm.reason.trim() || undefined, transactionType: type,
        });
        toast(body.message || 'Stock updated.');
        setAdjForm({ variantId: '', quantityChange: '', reason: '', type: 'Auto' });
        loadInventory(); loadInvTx(); refreshProducts();
      } catch (e) { setAdjMsg(apiErrorMessage(e)); }
    } else {
      const row = (invRows || []).find((v) => String(v.VariantId) === String(variantId));
      const newStock = adjustLocalVariantStock(variantId, change);
      if (newStock == null || newStock < 0) { setAdjMsg('That change would take stock below zero.'); setAdjBusy(false); return; }
      setDemoTx((list) => [{
        TransactionId: Date.now(), TransactionType: type, QuantityChange: change,
        QuantityAfter: newStock, Reason: adjForm.reason.trim() || 'Manual adjustment',
        ReferenceType: 'Adjustment', ReferenceId: null, CreatedAt: new Date().toISOString(),
        SKU: row?.SKU || '', Size: row?.Size || '', Colour: row?.Colour || '', ProductName: row?.ProductName || '',
      }, ...list]);
      toast(`Stock updated: ${row?.SKU || ''} → ${newStock} (demo mode — this device only).`);
      setAdjForm({ variantId: '', quantityChange: '', reason: '', type: 'Auto' });
      loadInventory();
    }
    setAdjBusy(false);
  };
  const searchOrdersOnServer = async () => {
    if (!apiMode) { setSearchedOrders(null); return; }
    const q = orderSearch.trim();
    if (!q) { setSearchedOrders(null); return; }
    try {
      const body = await ordersApi.list({ search: q, limit: 20 });
      setSearchedOrders((body.data || []).map((o) => ({
        id: o.OrderId, number: o.OrderNumber, customer: o.CustomerName || o.ShippingName,
        city: o.ShippingCity, total: Number(o.TotalAmount), subtotal: Number(o.Subtotal || 0),
        discount: Number(o.DiscountAmount || 0), delivery: Number(o.DeliveryCharge || 0),
        status: o.OrderStatus, payment: o.PaymentMethod, paymentStatus: o.PaymentStatus,
        date: fmtDate(o.CreatedAt), items: [], history: [],
      })));
    } catch (e) { toast(apiErrorMessage(e)); }
  };

  // --- Products: form + CRUD ----------------------------------------------
  const startAddProduct = () => {
    setEditingProductId(null);
    setProductForm(emptyProductForm());
    setProductFormError('');
    setShowProductForm(true);
  };
  const startEditProduct = async (product) => {
    setProductFormError('');
    setShowProductForm(true);
    if (apiMode) {
      try {
        const body = await productsApi.get(product.ProductId ?? product.id);
        const d = body.data;
        setEditingProductId(d.ProductId);
        setProductForm({
          name: d.Name, categoryId: String(d.CategoryId), categoryName: d.CategoryName || '',
          brand: d.Brand || 'FashionFlow', basePrice: String(d.BasePrice),
          originalPrice: d.OriginalPrice != null ? String(d.OriginalPrice) : '',
          costPrice: d.CostPrice != null ? String(d.CostPrice) : '',
          description: d.Description || '', isFeatured: !!d.IsFeatured,
          isBestSeller: !!d.IsBestSeller, isNewArrival: !!d.IsNewArrival,
          isPublished: !!d.IsPublished,
          images: (d.images || []).map((i) => i.ImageUrl),
          variants: (d.variants || []).map((v) => ({
            variantId: v.VariantId, size: v.Size, colour: v.Colour,
            colourHex: v.ColourHex || '#111111', sku: v.SKU, price: String(v.Price),
            costPrice: v.CostPrice != null ? String(v.CostPrice) : '', stockQty: String(v.StockQty),
          })),
        });
      } catch (e) { toast(apiErrorMessage(e)); setShowProductForm(false); }
      return;
    }
    const full = await ensureProductDetail(product.id);
    const p = full || product;
    setEditingProductId(p.id);
    setProductForm({
      name: p.name, categoryId: p.categoryName || p.category, categoryName: p.categoryName || p.category,
      brand: 'FashionFlow', basePrice: String(p.price),
      originalPrice: p.originalPrice != null ? String(p.originalPrice) : '',
      costPrice: p.costPrice != null ? String(p.costPrice) : '',
      description: p.description || '', isFeatured: !!p.featured,
      isBestSeller: !!p.bestseller, isNewArrival: !!p.isNew,
      isPublished: true, images: p.images || [],
      variants: (p.variants || []).map((v) => ({
        variantId: v.id, size: v.size, colour: v.colour, colourHex: v.hex || '#111111',
        sku: v.sku, price: String(v.price), costPrice: '', stockQty: String(v.stock),
      })),
    });
  };
  const setVariantField = (index, field, value) => {
    setProductForm((f) => ({
      ...f,
      variants: f.variants.map((v, i) => (i === index ? { ...v, [field]: value } : v)),
    }));
  };
  const autoSku = (v) => {
    const base = slugifyName(productForm.name) || 'product';
    return `${base}-${String(v.colour || '').replace(/[^a-z0-9]/gi, '').slice(0, 3).toUpperCase() || 'GEN'}-${v.size}`.toUpperCase();
  };
  const uploadProductImage = async (file) => {
    if (!file) return;
    setUploadingImage(true);
    try {
      if (apiMode) {
        const body = await adminApi.uploadImage(file);
        const url = body.data?.url || body.url;
        if (!url) throw new Error('Upload returned no URL.');
        setProductForm((f) => ({ ...f, images: [...f.images, url] }));
        toast('Image uploaded.');
      } else {
        // Demo mode has no server: keep a local preview URL for this session.
        const url = URL.createObjectURL(file);
        setProductForm((f) => ({ ...f, images: [...f.images, url] }));
        toast('Image added for this session (demo mode — start the API to upload it).');
      }
    } catch (e) { toast(apiErrorMessage(e)); }
    setUploadingImage(false);
  };
  const validateProductForm = () => {
    if (productForm.name.trim().length < 3) return 'Product name is required (min 3 characters).';
    if (!productForm.categoryId) return 'Choose a category.';
    if (productForm.basePrice === '' || Number(productForm.basePrice) < 0) return 'Base price must be 0 or more.';
    if (!productForm.variants.length) return 'Add at least one size/colour variant with stock.';
    const skus = new Set();
    for (const v of productForm.variants) {
      if (!v.colour.trim()) return 'Every variant needs a colour.';
      if (!v.sku.trim()) return 'Every variant needs a SKU (use the Auto button).';
      if (skus.has(v.sku.trim().toLowerCase())) return `Duplicate SKU: ${v.sku}.`;
      skus.add(v.sku.trim().toLowerCase());
      if (v.price === '' || Number(v.price) < 0) return 'Every variant needs a price of 0 or more.';
      if (!Number.isInteger(Number(v.stockQty)) || Number(v.stockQty) < 0) return 'Variant stock must be a whole number, 0 or more.';
    }
    return '';
  };
  const saveProduct = async () => {
    const error = validateProductForm();
    if (error) { setProductFormError(error); return; }
    setProductFormError('');
    setProductSaving(true);
    const categoryName = categoryOptions.find((c) => String(c.id) === String(productForm.categoryId))?.name || productForm.categoryName;
    const payload = {
      ...productForm,
      categoryName,
      variants: productForm.variants.map((v) => ({
        ...v,
        price: v.price === '' ? productForm.basePrice : v.price,
        stockQty: v.stockQty === '' ? '0' : v.stockQty,
      })),
    };
    const res = editingProductId
      ? await adminUpdateProduct(editingProductId, payload)
      : await adminCreateProduct(payload);
    setProductSaving(false);
    if (!res.ok) { setProductFormError(res.message || 'Could not save the product.'); return; }
    setShowProductForm(false);
    if (apiMode) loadAdminProducts();
  };
  const togglePublish = async (row) => {
    if (apiMode) {
      try {
        await productsApi.update(row.ProductId, { isPublished: !row.IsPublished });
        toast(row.IsPublished ? 'Product unpublished.' : 'Product published.');
        loadAdminProducts(); refreshProducts();
      } catch (e) { toast(apiErrorMessage(e)); }
      return;
    }
    setDemoUnpublished((prev) => {
      const next = new Set(prev);
      if (next.has(String(row.id))) { next.delete(String(row.id)); toast('Product published on this device (demo mode).'); }
      else { next.add(String(row.id)); toast('Product unpublished on this device (demo mode).'); }
      return next;
    });
  };
  const deleteProduct = async (row) => {
    const label = row.Name || row.name;
    if (!window.confirm(`Unpublish "${label}"? Past orders keep working; the product leaves the shop.`)) return;
    const res = await adminDeleteProduct(row.ProductId ?? row.id);
    if (res.ok && apiMode) loadAdminProducts();
    if (!res.ok) toast(res.message || 'Could not unpublish the product.');
  };

  // --- Customers ------------------------------------------------------------
  const openCustomer = async (row) => {
    if (!apiMode) {
      setCustDetail({ demo: true, ...row, addresses: [], orders: orders.filter((o) => o.customer === row.name) });
      return;
    }
    try {
      const body = await customersApi.get(row.CustomerId);
      setCustDetail(body.data || body);
    } catch (e) { toast(apiErrorMessage(e)); }
  };
  const toggleCustomerBlock = async (customer) => {
    const id = customer.CustomerId;
    const nextActive = !(customer.IsActive ?? true);
    if (!apiMode) {
      toast('Blocking a customer needs the API — demo mode keeps accounts active.');
      return;
    }
    try {
      await customersApi.setStatus(id, nextActive);
      toast(nextActive ? 'Customer account activated.' : 'Customer account blocked.');
      setCustDetail((d) => (d ? { ...d, IsActive: nextActive } : d));
      loadCustomers(custSearch);
    } catch (e) { toast(apiErrorMessage(e)); }
  };

  // --- Coupons ---------------------------------------------------------------
  const saveCoupon = async () => {
    if (!couponForm.code.trim() || couponForm.code.trim().length < 3) { toast('Coupon code is required (min 3 characters).'); return; }
    if (!couponForm.validTo) { toast('Expiry date is required.'); return; }
    if (Number(couponForm.discountValue) <= 0) { toast('Discount value must be greater than 0.'); return; }
    if (couponForm.discountType === 'Percentage' && Number(couponForm.discountValue) > 100) { toast('Percentage discount cannot exceed 100.'); return; }
    const payload = {
      code: couponForm.code.trim().toUpperCase(),
      discountType: couponForm.discountType,
      discountValue: Number(couponForm.discountValue),
      minimumOrderAmount: Number(couponForm.minimumOrderAmount || 0),
      maxDiscountAmount: couponForm.maxDiscountAmount === '' ? null : Number(couponForm.maxDiscountAmount),
      usageLimit: couponForm.usageLimit === '' ? null : Number(couponForm.usageLimit),
      validFrom: couponForm.validFrom || undefined,
      validTo: couponForm.validTo,
      isActive: couponForm.isActive,
    };
    setSaving(true);
    if (apiMode) {
      try {
        if (editingCouponId) await couponsApi.update(editingCouponId, payload);
        else await couponsApi.create(payload);
        toast(editingCouponId ? 'Coupon updated.' : 'Coupon created.');
        setCouponForm(emptyCouponForm()); setEditingCouponId(null); loadCoupons();
      } catch (e) { toast(apiErrorMessage(e)); }
    } else if (editingCouponId) {
      setLocalCoupons((list) => list.map((c) => (c.CouponId === editingCouponId
        ? { ...c, Code: payload.code, DiscountType: payload.discountType, DiscountValue: payload.discountValue, MinimumOrderAmount: payload.minimumOrderAmount, MaxDiscountAmount: payload.maxDiscountAmount, UsageLimit: payload.usageLimit, ValidTo: payload.validTo, IsActive: payload.isActive }
        : c)));
      toast('Coupon updated on this device (demo mode).');
    } else {
      setLocalCoupons((list) => [...list, { CouponId: Date.now(), ...payload, Code: payload.code, UsageCount: 0, ValidFrom: payload.validFrom || null }]);
      toast('Coupon created on this device (demo mode).');
      setCouponForm(emptyCouponForm()); setEditingCouponId(null);
    }
    setSaving(false);
  };
  const editCoupon = (c) => {
    setEditingCouponId(c.CouponId);
    setCouponForm({
      code: c.Code, discountType: c.DiscountType, discountValue: String(c.DiscountValue),
      minimumOrderAmount: String(c.MinimumOrderAmount ?? 0),
      maxDiscountAmount: c.MaxDiscountAmount != null ? String(c.MaxDiscountAmount) : '',
      usageLimit: c.UsageLimit != null ? String(c.UsageLimit) : '',
      validFrom: c.ValidFrom ? String(c.ValidFrom).slice(0, 10) : '',
      validTo: c.ValidTo ? String(c.ValidTo).slice(0, 10) : '',
      isActive: !!c.IsActive,
    });
  };
  const deactivateCoupon = async (c) => {
    if (!window.confirm(`Deactivate coupon ${c.Code}? Orders already placed keep their discount.`)) return;
    if (apiMode) {
      try { await couponsApi.deactivate(c.CouponId); toast('Coupon deactivated.'); loadCoupons(); }
      catch (e) { toast(apiErrorMessage(e)); }
    } else {
      setLocalCoupons((list) => list.map((x) => (x.CouponId === c.CouponId ? { ...x, IsActive: false } : x)));
      toast('Coupon deactivated on this device (demo mode).');
    }
  };

  // --- Categories -------------------------------------------------------------
  const saveCategory = async () => {
    if (categoryForm.name.trim().length < 2) { toast('Category name is required.'); return; }
    setSaving(true);
    if (apiMode) {
      try {
        await productsApi.createCategory({
          name: categoryForm.name.trim(),
          description: categoryForm.description.trim() || undefined,
          parentCategoryId: categoryForm.parentCategoryId ? Number(categoryForm.parentCategoryId) : undefined,
        });
        toast('Category created.');
        setCategoryForm({ name: '', description: '', parentCategoryId: '' });
        loadCategories();
      } catch (e) { toast(apiErrorMessage(e)); }
    } else {
      const name = categoryForm.name.trim();
      setCategories((list) => [...(list || categoryOptions), { id: name, name, slug: slugifyName(name), productCount: 0 }]);
      toast('Category added on this device (demo mode).');
      setCategoryForm({ name: '', description: '', parentCategoryId: '' });
    }
    setSaving(false);
  };

  // --- Settings ----------------------------------------------------------------
  const saveSettings = async () => {
    const payload = {
      store_name: settings.store_name.trim(),
      store_email: settings.store_email.trim(),
      store_phone: settings.store_phone.trim(),
      store_address: settings.store_address.trim(),
      currency: settings.currency,
      delivery_charge: Number(settings.delivery_charge),
      free_delivery_threshold: Number(settings.free_delivery_threshold),
      tax_rate: Number(settings.tax_rate),
      cod_enabled: settings.cod_enabled ? '1' : '0',
      online_payment_enabled: settings.online_payment_enabled ? '1' : '0',
      return_days: Number(settings.return_days),
      facebook_url: settings.facebook_url.trim(),
      instagram_url: settings.instagram_url.trim(),
      return_policy: settings.return_policy.trim(),
      shipping_policy: settings.shipping_policy.trim(),
      privacy_policy: settings.privacy_policy.trim(),
    };
    if (Number.isNaN(payload.delivery_charge) || Number.isNaN(payload.free_delivery_threshold) || Number.isNaN(payload.tax_rate)) {
      toast('Delivery charge, free-delivery threshold and tax must be numbers.');
      return;
    }
    setSaving(true);
    if (apiMode) {
      try {
        await adminApi.updateSettings(payload);
        toast('Settings saved.');
        setSettingsSaved(true);
      } catch (e) { toast(apiErrorMessage(e)); }
    } else {
      setSettingsForm((s) => ({ ...s, ...payload, cod_enabled: payload.cod_enabled === '1', online_payment_enabled: payload.online_payment_enabled === '1' }));
      toast('Settings saved on this device (demo mode).');
      setSettingsSaved(true);
    }
    setSaving(false);
  };

  // --- Normalised order detail (API raw shape vs demo context shape) ---
  const detailNorm = selectedOrder ? (orderDetail ? {
    number: orderDetail.OrderNumber, customer: orderDetail.CustomerName, phone: orderDetail.ShippingPhone,
    address: `${orderDetail.ShippingAddress || ''}, ${orderDetail.ShippingCity || ''}${orderDetail.ShippingPostalCode ? ` ${orderDetail.ShippingPostalCode}` : ''}`,
    status: orderDetail.OrderStatus, payment: orderDetail.PaymentMethod,
    paymentStatus: orderDetail.payments?.[0]?.Status || orderDetail.PaymentStatus,
    // Payment verification: the mock gateway ref (MOCK-…) proves the
    // sandbox check ran; a Refunded payment means the full total was
    // refunded on cancel/return (server sets Payments + Orders together).
    paymentRef: orderDetail.payments?.[0]?.TransactionRef || null,
    refundAmount: (orderDetail.payments || []).filter((p) => p.Status === 'Refunded')
      .reduce((s, p) => s + Number(p.Amount || 0), 0)
      || (orderDetail.PaymentStatus === 'Refunded' ? Number(orderDetail.TotalAmount) : 0),
    date: fmtDate(orderDetail.CreatedAt),
    subtotal: Number(orderDetail.Subtotal), discount: Number(orderDetail.DiscountAmount),
    delivery: Number(orderDetail.DeliveryCharge), tax: Number(orderDetail.TaxAmount),
    total: Number(orderDetail.TotalAmount), coupon: orderDetail.CouponCode,
    items: (orderDetail.items || []).map((i) => ({ name: i.ProductName, size: i.Size, colour: i.Colour, sku: i.SKU, price: Number(i.UnitPrice), qty: Number(i.Quantity), line: Number(i.LineTotal) })),
    history: (orderDetail.history || []).map((h) => ({ status: h.NewStatus, from: h.OldStatus, date: String(h.ChangedAt || '').slice(0, 19).replace('T', ' '), by: h.ChangedByName, notes: h.Notes })),
  } : {
    number: selectedOrder.number, customer: selectedOrder.customer, phone: '',
    address: selectedOrder.city, status: selectedOrder.status, payment: selectedOrder.payment,
    paymentStatus: selectedOrder.paymentStatus,
    paymentRef: selectedOrder.paymentRef || null,
    refundAmount: selectedOrder.refundAmount || 0,
    date: selectedOrder.date, subtotal: selectedOrder.subtotal || 0,
    discount: selectedOrder.discount || 0, delivery: selectedOrder.delivery || 0, tax: 0,
    total: selectedOrder.total, coupon: selectedOrder.couponCode,
    items: (selectedOrder.items || []).map((it) => ({ name: it.name, size: it.size, colour: it.colour, sku: it.sku, price: it.price, qty: it.qty, line: it.price * it.qty })),
    history: selectedOrder.history || [],
  }) : null;

  const productRows = apiMode
    ? (adminProducts || []).map((p) => ({
      key: p.ProductId, id: p.ProductId, ProductId: p.ProductId, name: p.Name,
      price: Number(p.BasePrice), category: p.CategoryName, published: !!p.IsPublished,
      featured: !!p.IsFeatured, bestseller: !!p.IsBestSeller,
      variants: Number(p.VariantCount), stock: Number(p.TotalStock),
    }))
    : products.map((p) => ({
      key: p.id, id: p.id, name: p.name, price: p.price, category: p.categoryName || p.category,
      published: !demoUnpublished.has(String(p.id)), featured: !!p.featured, bestseller: !!p.bestseller,
      variants: p.variants.length, stock: p.variants.reduce((s, v) => s + v.stock, 0),
    }));

  const customerRows = apiMode
    ? (apiCustomers || []).map((c) => ({
      key: c.CustomerId, CustomerId: c.CustomerId, name: c.FullName, email: c.Email,
      phone: c.Phone || '—', date: fmtDate(c.CreatedAt), orders: Number(c.TotalOrders),
      spent: Number(c.TotalSpent), active: !!c.IsActive, lastOrder: fmtDate(c.LastOrderAt),
    }))
    : demoCustomers.map((c) => ({
      key: c.name, name: c.name, email: '—', phone: '—', date: '—',
      orders: c.orders, spent: c.spent, active: true, lastOrder: '—', city: c.city,
    }));

  if (!user) return <Navigate to="/login" replace />;
  if (user.role === 'Customer') return <Navigate to="/account" replace />;

  return (
    <div className="max-w-site mx-auto px-4 py-10">
      <div className="flex flex-wrap justify-between gap-3 items-center">
        <div>
          <h1 className="text-3xl font-semibold">Admin dashboard</h1>
          <p className="text-muted text-sm mt-1">
            {user.name} · {user.role} · {apiMode
              ? 'Connected to the live API — figures come from the database.'
              : 'Demo mode — API not connected. Figures are computed from sample data on this device.'}
          </p>
          {apiMode && dashError && <p className="text-sm text-error mt-1">Dashboard could not be loaded ({dashError}) — showing sample data below.</p>}
        </div>
        <div className="flex items-center gap-3">
          <button type="button" onClick={() => { setShowPwForm((v) => !v); setPwMsg(''); }}
            className="h-10 px-4 text-sm font-medium border border-line rounded-sm bg-white hover:border-ink">
            Change my password
          </button>
          {/* Notifications bell — live API only; disabled (no fake data) in demo mode */}
          <div className="relative">
            <button
              type="button"
              onClick={toggleNotifications}
              disabled={!apiMode}
              title={apiMode ? 'Notifications' : 'Notifications need the live API — start the backend (demo mode has no notifications)'}
              aria-label={apiMode ? `Notifications${unreadCount ? `, ${unreadCount} unread` : ''}` : 'Notifications (unavailable in demo mode)'}
              className={`relative w-10 h-10 flex items-center justify-center border border-line rounded-sm bg-white ${apiMode ? 'hover:border-ink' : 'opacity-40 cursor-not-allowed'}`}
            >
              <Bell size={18} />
              {apiMode && unreadCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
            {notifOpen && apiMode && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setNotifOpen(false)} />
                <div className="absolute right-0 mt-2 w-[min(92vw,380px)] max-h-[70vh] overflow-y-auto bg-white border border-line rounded shadow-lg z-40">
                  <div className="flex items-center justify-between px-4 py-3 border-b border-line sticky top-0 bg-white">
                    <p className="font-semibold text-sm">Notifications</p>
                    <button type="button" onClick={markAllNotificationsRead} className="text-sm text-accent font-medium hover:underline">
                      Mark all read
                    </button>
                  </div>
                  {notifLoading && <p className="px-4 py-6 text-sm text-muted">Loading…</p>}
                  {!notifLoading && notifList && notifList.length === 0 && (
                    <p className="px-4 py-6 text-sm text-muted">No notifications yet. New orders, cancellations, returns, customer signups and reviews will appear here.</p>
                  )}
                  {!notifLoading && (notifList || []).map((n) => (
                    <button
                      key={n.NotificationId}
                      type="button"
                      onClick={() => openNotification(n)}
                      className={`w-full text-left px-4 py-3 border-b border-line last:border-b-0 hover:bg-neutral-50 ${n.IsRead ? '' : 'bg-accent-light/50'}`}
                    >
                      <span className="flex items-start gap-2">
                        {!n.IsRead && <span className="mt-1.5 w-2 h-2 rounded-full bg-red-600 shrink-0" />}
                        <span className="min-w-0">
                          <span className={`block text-sm ${n.IsRead ? 'font-medium' : 'font-semibold'}`}>{n.Title}</span>
                          <span className="block text-sm text-muted mt-0.5">{n.Message}</span>
                          <span className="block text-xs text-muted mt-1">{timeAgo(n.CreatedAt)}</span>
                        </span>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          <span className="text-sm bg-accent-light text-accent px-3 py-1.5 rounded-sm font-medium">
            {settings.currency} · Delivery {formatPKR(Number(settings.delivery_charge) || 0)} · Free over {formatPKR(Number(settings.free_delivery_threshold) || 0)}
          </span>
        </div>
      </div>

      {showPwForm && (
        <form onSubmit={submitOwnPassword} className="mt-6 border border-line rounded p-5 bg-surface max-w-xl">
          <h2 className="font-semibold">Change my password</h2>
          <p className="text-sm text-muted mt-1">For {user.name} ({user.role}). At delivery, replace the demo password with your own real password here.</p>
          <div className="grid gap-4 mt-4">
            <label className="block"><span className="label">Current password</span>
              <input type="password" required autoComplete="current-password" className="input mt-1" value={pwForm.current} onChange={(e) => setPwForm({ ...pwForm, current: e.target.value })} /></label>
            <label className="block"><span className="label">New password (min 8 characters)</span>
              <input type="password" required minLength={8} autoComplete="new-password" className="input mt-1" value={pwForm.next} onChange={(e) => setPwForm({ ...pwForm, next: e.target.value })} /></label>
            <label className="block"><span className="label">Confirm new password</span>
              <input type="password" required minLength={8} autoComplete="new-password" className="input mt-1" value={pwForm.confirm} onChange={(e) => setPwForm({ ...pwForm, confirm: e.target.value })} /></label>
          </div>
          {pwMsg && <p className={`text-sm mt-3 ${pwMsg.startsWith('Password changed') ? 'text-success' : 'text-error'}`}>{pwMsg}</p>}
          <div className="flex gap-3 mt-5">
            <button type="submit" className="btn-primary" disabled={pwBusy}>{pwBusy ? 'Saving…' : 'Save new password'}</button>
            <button type="button" className="btn-secondary" onClick={() => setShowPwForm(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="flex gap-2 mt-6 flex-wrap">
        {visibleTabs.map(([k, label]) => (
          <button key={k} onClick={() => { setTab(k); setSelectedOrder(null); setOrderDetail(null); setCustDetail(null); }} className={`px-5 h-10 rounded-sm text-sm font-medium border ${activeTab === k ? 'bg-ink text-white border-ink' : 'bg-white border-line hover:border-ink'}`}>{label}</button>
        ))}
      </div>

      {activeTab === 'dashboard' && (
        <div className="mt-8">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {dashView.cards.map(([label, value]) => (
              <div key={label} className="border border-line rounded bg-white p-5">
                <p className="label">{label}</p>
                <p className="text-2xl font-bold mt-2">{value}</p>
              </div>
            ))}
          </div>
          <div className="grid lg:grid-cols-2 gap-6 mt-6">
            <div className="border border-line rounded p-5">
              <h2 className="font-semibold">{dashView.chartTitle}</h2>
              <div className="h-64 mt-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dashView.chart}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DE" />
                    <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip formatter={(v) => formatPKR(v)} />
                    <Bar dataKey="total" fill="#0F766E" radius={[2, 2, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {dashView.chart.length === 0 && <p className="text-sm text-muted mt-2">No sales in this period yet.</p>}
            </div>
            <div className="border border-line rounded p-5">
              <h2 className="font-semibold">Best sellers</h2>
              <ul className="mt-4 space-y-3">
                {dashView.bestSellers.length === 0 && <li className="text-sm text-muted">No sales yet.</li>}
                {dashView.bestSellers.map(([name, qty]) => <li key={name} className="flex justify-between text-sm"><span>{name}</span><span className="font-medium">{qty} sold</span></li>)}
              </ul>
              <h2 className="font-semibold mt-8">Low stock — act now</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {dashView.lowStock.length === 0 && dashView.outStock.length === 0 && <li className="text-muted">No low-stock variants.</li>}
                {dashView.lowStock.slice(0, 5).map((v) => <li key={v.key} className="text-warning">{v.text}</li>)}
                {dashView.outStock.map((v) => <li key={v.key} className="text-error">{v.text}</li>)}
              </ul>
            </div>
          </div>
          <div className="border border-line rounded p-5 mt-6">
            <h2 className="font-semibold">Recent orders</h2>
            <div className="overflow-x-auto mt-3">
              <table className="w-full text-sm min-w-[640px]">
                <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Order</th><th>Customer</th><th>Total</th><th>Status</th><th>Date</th></tr></thead>
                <tbody>
                  {dashView.recentOrders.length === 0 && <tr><td colSpan="5" className="py-3 text-muted">No orders yet.</td></tr>}
                  {dashView.recentOrders.map((o) => <tr key={o.number} className="border-t border-line"><td className="py-2.5 font-medium">{o.number}</td><td>{o.customer}</td><td>{formatPKR(o.total)}</td><td className={statusClass(o.status)}>{o.status}</td><td>{o.date}</td></tr>)}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'orders' && (
        <div className="mt-8">
          <div className="flex gap-2 flex-wrap items-center mb-4">
            <input className="input !w-64" placeholder="Search by order number or ID…" value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') searchOrdersOnServer(); }} />
            <button className="btn-secondary !h-11 !px-4" onClick={searchOrdersOnServer}>Search</button>
            {searchedOrders && <button className="btn-ghost" onClick={() => { setSearchedOrders(null); setOrderSearch(''); }}>Clear search</button>}
            <div className="flex gap-2 flex-wrap ml-auto">
              {['All', 'Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled', 'Returned'].map((s) => (
                <button key={s} onClick={() => setStatusFilter(s)} className={`px-4 h-9 rounded-sm text-sm border ${statusFilter === s ? 'bg-ink text-white border-ink' : 'bg-white border-line'}`}>{s}</button>
              ))}
            </div>
          </div>

          {detailNorm && (
            <div className="border border-line rounded p-5 mb-6 bg-surface">
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-semibold text-lg">{detailNorm.number} · {detailNorm.customer}</h2>
                <button className="btn-ghost" onClick={() => { setSelectedOrder(null); setOrderDetail(null); }}>Close detail</button>
              </div>
              <p className="text-sm text-muted mt-1">
                {detailNorm.address}{detailNorm.phone ? ` · ${detailNorm.phone}` : ''} · {detailNorm.payment} ({detailNorm.paymentStatus})
                {detailNorm.coupon ? ` · Coupon ${detailNorm.coupon}` : ''} · Status: <span className={statusClass(detailNorm.status)}>{detailNorm.status}</span>
              </p>
              <p className="text-sm mt-1">
                Payment verification: {detailNorm.paymentRef
                  ? <span>Verified — ref <span className="font-medium">{detailNorm.paymentRef}</span>{detailNorm.paymentRef.startsWith('MOCK-') ? ' (mock sandbox, TEST MODE — no real money)' : ''}</span>
                  : detailNorm.payment === 'COD'
                    ? (detailNorm.paymentStatus === 'Paid' ? 'Cash collected on delivery.' : 'Cash on delivery — payment due when the order arrives.')
                    : 'No payment reference recorded.'}
              </p>
              {detailNorm.refundAmount > 0 && (
                <p className="text-sm text-error mt-1">Refund: {formatPKR(detailNorm.refundAmount)} — payment status {detailNorm.paymentStatus} (full order total refunded on return/cancel).</p>
              )}
              <ul className="text-sm mt-3 space-y-1">
                {detailNorm.items.map((it, i) => (
                  <li key={i} className="flex justify-between gap-3"><span>{it.name} · {it.size}/{it.colour}{it.sku ? ` · ${it.sku}` : ''} × {it.qty}</span><span className="font-medium">{formatPKR(it.line)}</span></li>
                ))}
              </ul>
              <div className="text-sm mt-3 space-y-1 border-t border-line pt-3 max-w-xs ml-auto">
                <p className="flex justify-between"><span>Subtotal</span><span>{formatPKR(detailNorm.subtotal)}</span></p>
                <p className="flex justify-between"><span>Discount</span><span>−{formatPKR(detailNorm.discount)}</span></p>
                <p className="flex justify-between"><span>Delivery</span><span>{formatPKR(detailNorm.delivery)}</span></p>
                {detailNorm.tax > 0 && <p className="flex justify-between"><span>Tax</span><span>{formatPKR(detailNorm.tax)}</span></p>}
                <p className="flex justify-between font-bold"><span>Total</span><span>{formatPKR(detailNorm.total)}</span></p>
              </div>
              <h3 className="font-semibold mt-5">Status history</h3>
              {orderDetailLoading && <p className="text-sm text-muted mt-2">Loading history…</p>}
              <ul className="text-sm text-muted mt-2 space-y-1">
                {detailNorm.history.length === 0 && <li>No history recorded.</li>}
                {detailNorm.history.map((h, i) => (
                  <li key={i}>{h.date} — {h.from ? `${h.from} → ` : ''}{h.status}{h.by ? ` by ${h.by}` : ''}{h.notes ? ` (${h.notes})` : ''}</li>
                ))}
              </ul>
              {canManageOrders && (
                <div className="flex gap-2 mt-4 flex-wrap">
                  {(NEXT_STATUS[detailNorm.status] || []).map((ns) => (
                    <button key={ns} onClick={() => changeOrderStatus(selectedOrder, ns)} className="btn-secondary !h-9 !px-4 !text-sm">Mark as {ns}</button>
                  ))}
                  {detailNorm.status === 'Delivered' && (
                    <button onClick={() => returnAndRefund(selectedOrder)} disabled={returning} className="btn-secondary !h-9 !px-4 !text-sm !text-error disabled:opacity-50">
                      {returning ? 'Processing refund…' : 'Return & refund'}
                    </button>
                  )}
                  <button onClick={() => window.print()} className="btn-secondary !h-9 !px-4 !text-sm">Print invoice</button>
                </div>
              )}
              {!canManageOrders && (
                <button onClick={() => window.print()} className="btn-secondary !h-9 !px-4 !text-sm mt-4">Print invoice</button>
              )}
              {!canManageOrders && <p className="text-sm text-muted mt-4">Customer Support is read-only on orders — status changes are done by the Order Manager.</p>}
              {/* Print-only invoice (hidden on screen) for this order. */}
              <InvoicePrint order={detailNorm} store={settings} />
            </div>
          )}

          <div className="space-y-4">
            {shownOrders.map((o) => (
              <div key={o.id} className="border border-line rounded p-5">
                <div className="flex flex-wrap justify-between gap-2"><p className="font-semibold">{o.number} · {o.customer} ({o.city})</p><p className="font-bold">{formatPKR(o.total)}</p></div>
                <p className="text-sm text-muted mt-1">{o.date} · {o.payment} ({o.paymentStatus}) · Status: <span className={statusClass(o.status)}>{o.status}</span></p>
                <ul className="text-sm text-muted mt-2">{(o.items || []).map((it, i) => <li key={i}>{it.name} · {it.size}/{it.colour} × {it.qty}</li>)}</ul>
                <div className="flex gap-2 mt-4 flex-wrap">
                  <button onClick={() => openOrderDetail(o)} className="btn-secondary !h-9 !px-4 !text-sm">View detail</button>
                  {canManageOrders && (NEXT_STATUS[o.status] || []).map((ns) => (
                    <button key={ns} onClick={() => changeOrderStatus(o, ns)} className="btn-secondary !h-9 !px-4 !text-sm">Mark as {ns}</button>
                  ))}
                </div>
              </div>
            ))}
            {shownOrders.length === 0 && <p className="text-muted">No orders with this status.</p>}
          </div>
        </div>
      )}

      {activeTab === 'products' && (
        <div className="mt-8">
          <div className="flex flex-wrap justify-between gap-3 items-center mb-4">
            <h2 className="font-semibold text-lg">Products & variant stock</h2>
            <button className="btn-primary !h-10" onClick={startAddProduct}>+ Add product</button>
          </div>

          {showProductForm && (
            <div className="border border-line rounded p-5 mb-6 bg-surface">
              <h3 className="font-semibold text-lg">{editingProductId ? 'Edit product' : 'Add product'}</h3>
              {productFormError && <p className="text-sm text-error mt-2">{productFormError}</p>}
              <div className="grid md:grid-cols-2 gap-4 mt-4">
                <label className="block"><span className="label">Product name *</span><input className="input mt-1" value={productForm.name} onChange={(e) => setProductForm({ ...productForm, name: e.target.value })} placeholder="e.g. Classic White Cotton Shirt" /></label>
                <label className="block"><span className="label">Category *</span>
                  <select className="input mt-1" value={productForm.categoryId} onChange={(e) => setProductForm({ ...productForm, categoryId: e.target.value })}>
                    <option value="">Choose a category…</option>
                    {categoryOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
                <label className="block"><span className="label">Brand</span><input className="input mt-1" value={productForm.brand} onChange={(e) => setProductForm({ ...productForm, brand: e.target.value })} /></label>
                <label className="block"><span className="label">Base price (Rs) *</span><input className="input mt-1" type="number" min="0" value={productForm.basePrice} onChange={(e) => setProductForm({ ...productForm, basePrice: e.target.value })} /></label>
                <label className="block"><span className="label">Original price (Rs) — before discount</span><input className="input mt-1" type="number" min="0" value={productForm.originalPrice} onChange={(e) => setProductForm({ ...productForm, originalPrice: e.target.value })} placeholder="Leave empty if no discount" /></label>
                <label className="block"><span className="label">Cost price (Rs) — for profit reports</span><input className="input mt-1" type="number" min="0" value={productForm.costPrice} onChange={(e) => setProductForm({ ...productForm, costPrice: e.target.value })} placeholder="Optional" /></label>
                <label className="block md:col-span-2"><span className="label">Description</span><textarea className="input !h-auto py-2 mt-1" rows="3" value={productForm.description} onChange={(e) => setProductForm({ ...productForm, description: e.target.value })} /></label>
              </div>

              <div className="mt-5">
                <p className="label">Images</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {productForm.images.map((url, i) => (
                    <div key={i} className="relative w-20 h-24 border border-line rounded-sm overflow-hidden bg-white">
                      <img src={url} alt="" className="w-full h-full object-cover" />
                      <button type="button" onClick={() => setProductForm((f) => ({ ...f, images: f.images.filter((_, x) => x !== i) }))} className="absolute top-0 right-0 bg-ink text-white text-xs px-1.5 py-0.5">✕</button>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2 mt-3 flex-wrap items-center">
                  <label className="btn-secondary !h-10 !px-4 !text-sm cursor-pointer">
                    {uploadingImage ? 'Uploading…' : 'Upload image'}
                    <input type="file" accept="image/*" className="hidden" disabled={uploadingImage} onChange={(e) => { uploadProductImage(e.target.files?.[0]); e.target.value = ''; }} />
                  </label>
                  <input className="input !w-80" placeholder="…or paste an image URL" value={imageUrlInput} onChange={(e) => setImageUrlInput(e.target.value)} />
                  <button type="button" className="btn-secondary !h-10 !px-4 !text-sm" onClick={() => { if (imageUrlInput.trim()) { setProductForm((f) => ({ ...f, images: [...f.images, imageUrlInput.trim()] })); setImageUrlInput(''); } }}>Add URL</button>
                  <span className="text-xs text-muted">Uploads go to the server&apos;s local /images folder (free). Max 5 MB per image.</span>
                </div>
              </div>

              <div className="mt-6">
                <p className="label">Variants — one row per size × colour, each with its own SKU, price and stock *</p>
                <div className="overflow-x-auto mt-2">
                  <table className="w-full text-sm min-w-[760px]">
                    <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2 pr-2">Size</th><th className="pr-2">Colour</th><th className="pr-2">Hex</th><th className="pr-2">SKU</th><th className="pr-2">Price (Rs)</th><th className="pr-2">Cost (Rs)</th><th className="pr-2">Stock</th><th /></tr></thead>
                    <tbody>
                      {productForm.variants.map((v, i) => (
                        <tr key={i} className="border-t border-line">
                          <td className="py-2 pr-2"><select className="select !h-9" value={v.size} onChange={(e) => setVariantField(i, 'size', e.target.value)}>{SIZES.map((s) => <option key={s}>{s}</option>)}</select></td>
                          <td className="pr-2"><input className="input !h-9 !w-24" value={v.colour} onChange={(e) => setVariantField(i, 'colour', e.target.value)} /></td>
                          <td className="pr-2"><input type="color" className="h-9 w-10 border border-line rounded-sm bg-white" value={v.colourHex} onChange={(e) => setVariantField(i, 'colourHex', e.target.value)} /></td>
                          <td className="pr-2"><div className="flex gap-1"><input className="input !h-9 !w-32" value={v.sku} onChange={(e) => setVariantField(i, 'sku', e.target.value)} placeholder="SKU" /><button type="button" className="btn-ghost whitespace-nowrap" onClick={() => setVariantField(i, 'sku', autoSku(v))}>Auto</button></div></td>
                          <td className="pr-2"><input className="input !h-9 !w-20" type="number" min="0" value={v.price} onChange={(e) => setVariantField(i, 'price', e.target.value)} placeholder={productForm.basePrice || '0'} /></td>
                          <td className="pr-2"><input className="input !h-9 !w-20" type="number" min="0" value={v.costPrice} onChange={(e) => setVariantField(i, 'costPrice', e.target.value)} /></td>
                          <td className="pr-2"><input className="input !h-9 !w-16" type="number" min="0" step="1" value={v.stockQty} onChange={(e) => setVariantField(i, 'stockQty', e.target.value)} /></td>
                          <td><button type="button" className="btn-ghost text-error" onClick={() => setProductForm((f) => ({ ...f, variants: f.variants.filter((_, x) => x !== i) }))}>Remove</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button type="button" className="btn-secondary !h-9 !px-4 !text-sm mt-3" onClick={() => setProductForm((f) => ({ ...f, variants: [...f.variants, { size: 'M', colour: '', colourHex: '#111111', sku: '', price: '', costPrice: '', stockQty: '10' }] }))}>+ Add variant</button>
              </div>

              <div className="flex gap-4 mt-6 flex-wrap">
                {[
                  ['isFeatured', 'Featured'], ['isBestSeller', 'Best seller'],
                  ['isNewArrival', 'New arrival'], ['isPublished', 'Published (visible in shop)'],
                ].map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={productForm[key]} onChange={(e) => setProductForm({ ...productForm, [key]: e.target.checked })} />{label}</label>
                ))}
              </div>
              <div className="flex gap-3 mt-6">
                <button className="btn-primary" disabled={productSaving} onClick={saveProduct}>{productSaving ? 'Saving…' : editingProductId ? 'Save changes' : 'Create product'}</button>
                <button className="btn-secondary" onClick={() => setShowProductForm(false)}>Cancel</button>
              </div>
            </div>
          )}

          <div className="border border-line rounded p-5 overflow-x-auto">
            <table className="w-full text-sm min-w-[720px]">
              <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Product</th><th>Category</th><th>Price</th><th>Variants</th><th>Total stock</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {productRows.length === 0 && <tr><td colSpan="7" className="py-3 text-muted">No products yet — add your first one above.</td></tr>}
                {productRows.map((p) => (
                  <tr key={p.key} className="border-t border-line">
                    <td className="py-2.5"><Link to={`/product/${p.id}`} className="font-medium hover:text-accent">{p.name}</Link>{p.featured && <span className="text-xs text-accent ml-2">Featured</span>}{p.bestseller && <span className="text-xs text-accent ml-2">Best seller</span>}</td>
                    <td>{p.category || '—'}</td>
                    <td>{formatPKR(p.price)}</td>
                    <td>{p.variants}</td>
                    <td className={p.stock <= 5 ? 'text-warning font-medium' : ''}>{p.stock}</td>
                    <td className={p.published ? 'text-success' : 'text-muted'}>{p.published ? 'Published' : 'Unpublished'}</td>
                    <td>
                      <div className="flex gap-2 flex-wrap">
                        <button className="btn-ghost" onClick={() => startEditProduct(p)}>Edit</button>
                        <button className="btn-ghost" onClick={() => togglePublish(p)}>{p.published ? 'Unpublish' : 'Publish'}</button>
                        {canDeleteProduct && <button className="btn-ghost text-error" onClick={() => deleteProduct(p)}>Delete</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-sm text-muted mt-4">
              {apiMode ? 'Products come from the database (published and unpublished). Deleting unpublishes — past orders keep working.' : 'Demo mode — products are the sample catalogue on this device. Start the API to manage the real catalogue.'}
            </p>
          </div>
        </div>
      )}

      {activeTab === 'inventory' && (
        <div className="mt-8">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {[
              ['Total variants', (invRows || []).length],
              ['Low stock (below threshold)', (invRows || []).filter((v) => Number(v.StockQty) > 0 && Number(v.StockQty) < Number(v.LowStockThreshold || 5)).length],
              ['Out of stock', (invRows || []).filter((v) => Number(v.StockQty) === 0).length],
            ].map(([label, value]) => (
              <div key={label} className="border border-line rounded bg-white p-5">
                <p className="label">{label}</p>
                <p className="text-2xl font-bold mt-2">{value}</p>
              </div>
            ))}
          </div>

          <div className="border border-line rounded p-5 mt-6 bg-surface">
            <h2 className="font-semibold text-lg">Adjust stock</h2>
            <p className="text-sm text-muted mt-1">Pick a variant, then add (+) or remove (−) units. Every adjustment is written to the movement history below{apiMode ? ' (database ledger).' : ' (this device only in demo mode).'}</p>
            {adjMsg && <p className="text-sm text-error mt-2">{adjMsg}</p>}
            <div className="grid md:grid-cols-4 gap-4 mt-4">
              <label className="block md:col-span-2"><span className="label">Variant *</span>
                <select className="input mt-1" value={adjForm.variantId} onChange={(e) => setAdjForm({ ...adjForm, variantId: e.target.value })}>
                  <option value="">Choose a variant…</option>
                  {(invRows || []).map((v) => (
                    <option key={v.VariantId} value={v.VariantId}>{v.ProductName} · {v.Size}/{v.Colour} · {v.SKU} — {v.StockQty} in stock</option>
                  ))}
                </select>
              </label>
              <label className="block"><span className="label">Quantity change * (+ add / − remove)</span><input className="input mt-1" type="number" step="1" value={adjForm.quantityChange} onChange={(e) => setAdjForm({ ...adjForm, quantityChange: e.target.value })} placeholder="e.g. 10 or -3" /></label>
              <label className="block"><span className="label">Type</span>
                <select className="input mt-1" value={adjForm.type} onChange={(e) => setAdjForm({ ...adjForm, type: e.target.value })}>
                  <option value="Auto">Auto (add = Stock-in, remove = Stock-out)</option>
                  <option value="StockIn">Stock-in</option>
                  <option value="StockOut">Stock-out</option>
                  <option value="Adjustment">Adjustment</option>
                </select>
              </label>
              <label className="block md:col-span-2"><span className="label">Reason</span><input className="input mt-1" value={adjForm.reason} onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })} placeholder="e.g. New delivery from supplier" /></label>
              <div className="flex items-end"><button className="btn-primary" disabled={adjBusy} onClick={submitAdjustment}>{adjBusy ? 'Saving…' : 'Apply adjustment'}</button></div>
            </div>
            <p className="text-xs text-muted mt-3">Removing more units than are in stock is rejected — stock can never go below zero, and a removal that fails leaves nothing changed.</p>
          </div>

          <div className="border border-line rounded p-5 mt-6 overflow-x-auto">
            <h2 className="font-semibold mb-3">Variant stock</h2>
            <table className="w-full text-sm min-w-[720px]">
              <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">SKU</th><th>Product</th><th>Size</th><th>Colour</th><th>Stock</th><th>Status</th></tr></thead>
              <tbody>
                {(invRows || []).length === 0 && <tr><td colSpan="6" className="py-3 text-muted">No variants found.</td></tr>}
                {(invRows || []).map((v) => {
                  const stock = Number(v.StockQty);
                  const threshold = Number(v.LowStockThreshold || 5);
                  const status = stock === 0 ? 'Out of stock' : stock < threshold ? 'Low stock' : 'In stock';
                  return (
                    <tr key={v.VariantId} className="border-t border-line">
                      <td className="py-2.5 font-medium">{v.SKU}</td>
                      <td>{v.ProductName}</td><td>{v.Size}</td><td>{v.Colour}</td>
                      <td className={stock === 0 ? 'text-error font-medium' : stock < threshold ? 'text-warning font-medium' : ''}>{stock}</td>
                      <td className={stock === 0 ? 'text-error' : stock < threshold ? 'text-warning' : 'text-success'}>{status}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="border border-line rounded p-5 mt-6 overflow-x-auto">
            <div className="flex flex-wrap justify-between gap-2 items-center mb-3">
              <h2 className="font-semibold">Movement history</h2>
              {apiMode && <button className="btn-ghost" onClick={loadInvTx}>Refresh</button>}
            </div>
            {invTxLoading && <p className="text-sm text-muted">Loading history…</p>}
            <table className="w-full text-sm min-w-[720px]">
              <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Date</th><th>Product / variant</th><th>Type</th><th>Qty change</th><th>Stock after</th><th>Reason / reference</th></tr></thead>
              <tbody>
                {((apiMode ? (invTx || []) : demoTx)).length === 0 && <tr><td colSpan="6" className="py-3 text-muted">{apiMode ? 'No stock movements recorded yet.' : 'No adjustments made yet in this session — use the form above, or place an order to see a Sale entry (API mode).'}</td></tr>}
                {(apiMode ? (invTx || []) : demoTx).map((t) => (
                  <tr key={t.TransactionId} className="border-t border-line">
                    <td className="py-2.5">{String(t.CreatedAt || '').slice(0, 19).replace('T', ' ')}</td>
                    <td>{t.ProductName} · {t.Size}/{t.Colour} · {t.SKU}</td>
                    <td>{t.TransactionType}{t.ReferenceType === 'Order' ? ` (Order #${t.ReferenceId})` : ''}</td>
                    <td className={Number(t.QuantityChange) < 0 ? 'text-error font-medium' : 'text-success font-medium'}>
                      {Number(t.QuantityChange) > 0 ? `+${t.QuantityChange}` : t.QuantityChange}
                    </td>
                    <td>{t.QuantityAfter}</td>
                    <td className="text-muted">{t.Reason || '—'}{t.CreatedByName ? ` · by ${t.CreatedByName}` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === 'reports' && (
        <div className="mt-8">
          <div className="border border-line rounded p-5 bg-surface">
            <h2 className="font-semibold text-lg">Finance reports</h2>
            {!apiMode && <p className="text-sm text-muted mt-1">Demo mode — figures are computed from the sample orders on this device. Start the API for live database figures.</p>}
            <div className="flex gap-3 flex-wrap items-end mt-4">
              <label className="block"><span className="label">Group by</span>
                <select className="select mt-1" value={reportGroup} onChange={(e) => setReportGroup(e.target.value)}>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </label>
              <label className="block"><span className="label">From</span><input type="date" className="input mt-1" value={reportFrom} onChange={(e) => setReportFrom(e.target.value)} /></label>
              <label className="block"><span className="label">To</span><input type="date" className="input mt-1" value={reportTo} onChange={(e) => setReportTo(e.target.value)} /></label>
              <button className="btn-primary !h-11" disabled={reportLoading} onClick={loadReport}>{reportLoading ? 'Loading…' : 'Load report'}</button>
              <button className="btn-secondary !h-11" onClick={exportReportCsv}>Export CSV</button>
            </div>
            {reportError && <p className="text-sm text-error mt-3">{reportError}</p>}
          </div>

          {reportData?.summary && (
            <>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-4 mt-6">
                {[
                  ['Gross revenue', formatPKR(reportData.summary.grossRevenue)],
                  ['Orders', reportData.summary.orders],
                  ['Delivered revenue', formatPKR(reportData.summary.deliveredRevenue)],
                  ['Discounts given', `−${formatPKR(reportData.summary.discounts)}`],
                  ['Delivery charges', formatPKR(reportData.summary.deliveryCharges)],
                  ['Refunds', `−${formatPKR(reportData.summary.refunds)}`],
                  ['Est. gross profit', formatPKR(reportData.summary.estimatedGrossProfit)],
                ].map(([label, value]) => (
                  <div key={label} className="border border-line rounded bg-white p-5">
                    <p className="label">{label}</p>
                    <p className="text-2xl font-bold mt-2">{value}</p>
                  </div>
                ))}
              </div>
              <p className="text-sm text-muted mt-3">
                Revenue is what customers paid; profit is revenue minus product cost. Profit is an estimate:
                {reportData.summary.profitIncomplete
                  ? ' some delivered items have no cost price recorded, so this profit figure is incomplete (it counts only lines with a known cost) — add cost prices on products to complete it.'
                  : ' every delivered line in this period has a cost price, so the profit figure is complete for this range.'}
              </p>

              <div className="grid lg:grid-cols-2 gap-6 mt-6">
                <div className="border border-line rounded p-5">
                  <h2 className="font-semibold">Payment method breakdown</h2>
                  <div className="h-56 mt-4">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={(reportData.summary.paymentMethodBreakdown || []).map((b) => ({ method: b.paymentMethod, revenue: b.revenue }))}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E5E2DE" />
                        <XAxis dataKey="method" tick={{ fontSize: 12 }} />
                        <YAxis tick={{ fontSize: 12 }} />
                        <Tooltip formatter={(v) => formatPKR(v)} />
                        <Bar dataKey="revenue" fill="#0F766E" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <ul className="mt-2 space-y-1 text-sm">
                    {(reportData.summary.paymentMethodBreakdown || []).length === 0 && <li className="text-muted">No payments in this period.</li>}
                    {(reportData.summary.paymentMethodBreakdown || []).map((b) => (
                      <li key={b.paymentMethod} className="flex justify-between"><span>{b.paymentMethod} · {b.orders} order(s)</span><span className="font-medium">{formatPKR(b.revenue)}</span></li>
                    ))}
                  </ul>
                </div>
                <div className="border border-line rounded p-5">
                  <h2 className="font-semibold">Top products</h2>
                  <ul className="mt-4 space-y-3">
                    {(reportData.summary.topProducts || []).length === 0 && <li className="text-sm text-muted">No sales in this period.</li>}
                    {(reportData.summary.topProducts || []).map((p) => (
                      <li key={p.ProductId || p.Name} className="flex justify-between text-sm"><span>{p.Name} · {p.unitsSold} sold</span><span className="font-medium">{formatPKR(p.revenue)}</span></li>
                    ))}
                  </ul>
                  <h2 className="font-semibold mt-8">Sales by period</h2>
                  <div className="overflow-x-auto mt-2">
                    <table className="w-full text-sm min-w-[360px]">
                      <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Period</th><th>Orders</th><th>Revenue</th><th>Refunds</th></tr></thead>
                      <tbody>
                        {(reportData.rows || []).length === 0 && <tr><td colSpan="4" className="py-3 text-muted">No orders in this period.</td></tr>}
                        {(reportData.rows || []).map((r) => (
                          <tr key={r.period} className="border-t border-line">
                            <td className="py-2">{r.period}</td><td>{r.orders}</td><td>{formatPKR(r.grossRevenue)}</td><td>{formatPKR(r.refunds)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </>
          )}

          <div className="border border-line rounded p-5 mt-6 overflow-x-auto">
            <h2 className="font-semibold mb-3">Newsletter subscribers {apiMode && newsletterList ? `(${newsletterList.length})` : `(${subscribers.length})`}</h2>
            <ul className="text-sm space-y-1">
              {(apiMode ? (newsletterList || []) : subscribers).length === 0 && <li className="text-muted">No subscribers yet.</li>}
              {(apiMode ? (newsletterList || []) : subscribers).map((s) => (
                <li key={s.SubscriberId || s} className="flex justify-between gap-3 border-b border-line pb-1.5">
                  <span>{s.Email || s}</span>
                  <span className="text-muted">{s.SubscribedAt ? fmtDate(s.SubscribedAt) : ''}{s.IsActive === false ? ' · unsubscribed' : ''}</span>
                </li>
              ))}
            </ul>
            {!apiMode && <p className="text-sm text-muted mt-3">Demo mode — subscriber emails are stored on this device. Start the API to see the server list.</p>}
          </div>
        </div>
      )}

      {activeTab === 'customers' && (
        <div className="mt-8">
          <div className="flex gap-2 flex-wrap items-center mb-4">
            <input className="input !w-72" placeholder="Search name, email or phone…" value={custSearch} onChange={(e) => setCustSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && apiMode) loadCustomers(custSearch.trim()); }} />
            {apiMode && <button className="btn-secondary !h-11 !px-4" onClick={() => loadCustomers(custSearch.trim())}>Search</button>}
            {!apiMode && <span className="text-sm text-muted">Demo mode — searching filters the customers below by name.</span>}
          </div>
          {custDetail && (
            <div className="border border-line rounded p-5 mb-6 bg-surface">
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-semibold text-lg">{custDetail.FullName || custDetail.name}</h2>
                <button className="btn-ghost" onClick={() => setCustDetail(null)}>Close</button>
              </div>
              <p className="text-sm text-muted mt-1">
                {custDetail.Email || custDetail.email || ''}{custDetail.Phone ? ` · ${custDetail.Phone}` : ''} · Joined {fmtDate(custDetail.CreatedAt || custDetail.date)}
                {' · '}Orders: <span className="font-medium text-ink">{custDetail.TotalOrders ?? custDetail.orders ?? 0}</span>
                {' · '}Spent: <span className="font-medium text-ink">{formatPKR(Number(custDetail.TotalSpent ?? custDetail.spent ?? 0))}</span>
                {' · '}Status: <span className={custDetail.IsActive === false ? 'text-error' : 'text-success'}>{custDetail.IsActive === false ? 'Blocked' : 'Active'}</span>
              </p>
              {custDetail.addresses?.length > 0 && (
                <div className="mt-3"><h3 className="font-semibold text-sm">Addresses</h3>
                  <ul className="text-sm text-muted mt-1">{custDetail.addresses.map((a) => <li key={a.AddressId}>{a.FullName} — {a.AddressLine1}, {a.City}{a.IsDefault ? ' (default)' : ''}</li>)}</ul>
                </div>
              )}
              <h3 className="font-semibold text-sm mt-4">Purchase history</h3>
              <ul className="text-sm text-muted mt-1 space-y-1">
                {(custDetail.orders || []).length === 0 && <li>No orders yet.</li>}
                {(custDetail.orders || []).map((o) => (
                  <li key={o.OrderId || o.id} className="flex justify-between gap-3"><span>{o.OrderNumber || o.number} · {fmtDate(o.CreatedAt || o.date)} · {o.OrderStatus || o.status}</span><span className="font-medium text-ink">{formatPKR(Number(o.TotalAmount ?? o.total ?? 0))}</span></li>
                ))}
              </ul>
              {apiMode && custDetail.CustomerId && (
                <button className="btn-secondary !h-9 !px-4 !text-sm mt-4" onClick={() => toggleCustomerBlock(custDetail)}>
                  {custDetail.IsActive === false ? 'Unblock account' : 'Block account'}
                </button>
              )}
            </div>
          )}
          <div className="border border-line rounded p-5 overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Customer</th><th>Email</th><th>Phone</th><th>Joined</th><th>Orders</th><th>Total spent</th><th>Status</th><th /></tr></thead>
              <tbody>
                {customerRows.filter((c) => !apiMode && custSearch ? c.name.toLowerCase().includes(custSearch.toLowerCase()) : true).map((c) => (
                  <tr key={c.key} className="border-t border-line">
                    <td className="py-2.5 font-medium">{c.name}</td>
                    <td>{c.email}</td><td>{c.phone}</td><td>{c.date}</td>
                    <td>{c.orders}</td><td>{formatPKR(c.spent)}</td>
                    <td className={c.active ? 'text-success' : 'text-error'}>{c.active ? 'Active' : 'Blocked'}</td>
                    <td><button className="btn-ghost" onClick={() => openCustomer(c)}>View</button></td>
                  </tr>
                ))}
                {customerRows.length === 0 && <tr><td colSpan="8" className="py-3 text-muted">No customers found.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="text-sm text-muted mt-4">Newsletter subscribers: <span className="font-medium text-ink">{apiMode && newsletterList ? newsletterList.length : subscribers.length}</span>{apiMode ? ' (live list — see the Reports tab for emails).' : ' (stored on this device).'}</p>
        </div>
      )}

      {activeTab === 'coupons' && (
        <div className="mt-8">
          <div className="border border-line rounded p-5 mb-6 bg-surface">
            <h2 className="font-semibold text-lg">{editingCouponId ? 'Edit coupon' : 'Create coupon'}</h2>
            <div className="grid md:grid-cols-3 gap-4 mt-4">
              <label className="block"><span className="label">Code *</span><input className="input mt-1 uppercase" value={couponForm.code} onChange={(e) => setCouponForm({ ...couponForm, code: e.target.value.toUpperCase() })} placeholder="EID20" /></label>
              <label className="block"><span className="label">Discount type</span>
                <select className="input mt-1" value={couponForm.discountType} onChange={(e) => setCouponForm({ ...couponForm, discountType: e.target.value })}>
                  <option value="Percentage">Percentage (%)</option>
                  <option value="FixedAmount">Fixed amount (Rs)</option>
                </select>
              </label>
              <label className="block"><span className="label">{couponForm.discountType === 'Percentage' ? 'Discount % *' : 'Discount (Rs) *'}</span><input className="input mt-1" type="number" min="0" value={couponForm.discountValue} onChange={(e) => setCouponForm({ ...couponForm, discountValue: e.target.value })} /></label>
              <label className="block"><span className="label">Minimum order (Rs)</span><input className="input mt-1" type="number" min="0" value={couponForm.minimumOrderAmount} onChange={(e) => setCouponForm({ ...couponForm, minimumOrderAmount: e.target.value })} /></label>
              <label className="block"><span className="label">Max discount (Rs) — optional</span><input className="input mt-1" type="number" min="0" value={couponForm.maxDiscountAmount} onChange={(e) => setCouponForm({ ...couponForm, maxDiscountAmount: e.target.value })} /></label>
              <label className="block"><span className="label">Usage limit — optional</span><input className="input mt-1" type="number" min="1" value={couponForm.usageLimit} onChange={(e) => setCouponForm({ ...couponForm, usageLimit: e.target.value })} /></label>
              <label className="block"><span className="label">Valid from</span><input className="input mt-1" type="date" value={couponForm.validFrom} onChange={(e) => setCouponForm({ ...couponForm, validFrom: e.target.value })} /></label>
              <label className="block"><span className="label">Valid to *</span><input className="input mt-1" type="date" value={couponForm.validTo} onChange={(e) => setCouponForm({ ...couponForm, validTo: e.target.value })} /></label>
              <label className="flex items-center gap-2 text-sm mt-6"><input type="checkbox" checked={couponForm.isActive} onChange={(e) => setCouponForm({ ...couponForm, isActive: e.target.checked })} />Active</label>
            </div>
            <div className="flex gap-3 mt-5">
              <button className="btn-primary" disabled={saving} onClick={saveCoupon}>{saving ? 'Saving…' : editingCouponId ? 'Save changes' : 'Create coupon'}</button>
              {editingCouponId && <button className="btn-secondary" onClick={() => { setEditingCouponId(null); setCouponForm(emptyCouponForm()); }}>Cancel edit</button>}
            </div>
          </div>
          <div className="border border-line rounded p-5 overflow-x-auto">
            <table className="w-full text-sm min-w-[680px]">
              <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Code</th><th>Discount</th><th>Min order</th><th>Used / limit</th><th>Valid to</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>
                {couponsShown.length === 0 && <tr><td colSpan="7" className="py-3 text-muted">No coupons yet.</td></tr>}
                {couponsShown.map((c) => (
                  <tr key={c.CouponId} className="border-t border-line">
                    <td className="py-2.5 font-medium">{c.Code}</td>
                    <td>{c.DiscountType === 'Percentage' ? `${c.DiscountValue}%` : formatPKR(Number(c.DiscountValue))}</td>
                    <td>{formatPKR(Number(c.MinimumOrderAmount || 0))}</td>
                    <td>{Number(c.UsageCount || 0)}{c.UsageLimit != null ? ` / ${c.UsageLimit}` : ' / —'}</td>
                    <td>{fmtDate(c.ValidTo)}</td>
                    <td className={c.IsActive ? 'text-success' : 'text-muted'}>{c.IsActive ? 'Active' : 'Inactive'}</td>
                    <td>
                      <div className="flex gap-2">
                        <button className="btn-ghost" onClick={() => editCoupon(c)}>Edit</button>
                        {c.IsActive && <button className="btn-ghost text-error" onClick={() => deactivateCoupon(c)}>Deactivate</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!apiMode && <p className="text-sm text-muted mt-4">Demo mode — coupons are saved on this device only. Start the API to manage real coupons.</p>}
          </div>
        </div>
      )}

      {activeTab === 'categories' && (
        <div className="mt-8">
          <div className="border border-line rounded p-5 mb-6 bg-surface">
            <h2 className="font-semibold text-lg">Create category</h2>
            <div className="grid md:grid-cols-3 gap-4 mt-4">
              <label className="block"><span className="label">Name *</span><input className="input mt-1" value={categoryForm.name} onChange={(e) => setCategoryForm({ ...categoryForm, name: e.target.value })} placeholder="e.g. Winter Collection" /></label>
              <label className="block"><span className="label">Description</span><input className="input mt-1" value={categoryForm.description} onChange={(e) => setCategoryForm({ ...categoryForm, description: e.target.value })} /></label>
              <label className="block"><span className="label">Parent category (optional)</span>
                <select className="input mt-1" value={categoryForm.parentCategoryId} onChange={(e) => setCategoryForm({ ...categoryForm, parentCategoryId: e.target.value })}>
                  <option value="">None — top-level category</option>
                  {categoryOptions.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
            <button className="btn-primary mt-5" disabled={saving} onClick={saveCategory}>{saving ? 'Saving…' : 'Create category'}</button>
          </div>
          <div className="border border-line rounded p-5">
            <h2 className="font-semibold">All categories</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {categoryOptions.length === 0 && <li className="text-muted">No categories yet.</li>}
              {categoryOptions.map((c) => (
                <li key={c.id} className="flex justify-between gap-3 border-b border-line pb-2">
                  <span className="font-medium">{c.name}</span>
                  <span className="text-muted">{c.productCount != null ? `${c.productCount} product(s)` : ''}{c.slug ? ` · /${c.slug}` : ''}</span>
                </li>
              ))}
            </ul>
            {!apiMode && <p className="text-sm text-muted mt-4">Demo mode — categories are derived from the sample catalogue on this device.</p>}
          </div>
        </div>
      )}

      {activeTab === 'staff' && (
        <div className="mt-8">
          <div className="border border-line rounded p-5 overflow-x-auto">
            <h2 className="font-semibold mb-3">Staff & roles</h2>
            <table className="w-full text-sm min-w-[640px]">
              <thead><tr className="text-left text-muted text-xs uppercase tracking-wide"><th className="py-2">Name</th><th>Email</th><th>Role</th><th>Department</th><th>Employee code</th><th>Status</th><th>Joined</th><th>Password</th></tr></thead>
              <tbody>
                {(apiMode ? (staffList || []) : demoUsers.filter((u) => u.role !== 'Customer')).map((s) => (
                  <tr key={s.UserId || s.email} className="border-t border-line">
                    <td className="py-2.5 font-medium">{s.FullName || s.name}</td>
                    <td>{s.Email || s.email}</td>
                    <td>{s.RoleName || s.role}</td>
                    <td>{s.Department || '—'}</td>
                    <td>{s.EmployeeCode || '—'}</td>
                    <td className={(s.IsActive === false) ? 'text-error' : 'text-success'}>{s.IsActive === false ? 'Inactive' : 'Active'}</td>
                    <td>{fmtDate(s.CreatedAt)}</td>
                    <td>{apiMode && s.UserId
                      ? <button type="button" className="text-accent font-medium hover:underline"
                          onClick={() => { setResetTarget(s); setResetForm({ next: '', confirm: '' }); setResetMsg(''); }}>Reset password</button>
                      : <span className="text-muted">API only</span>}</td>
                  </tr>
                ))}
                {apiMode && staffList !== null && staffList.length === 0 && <tr><td colSpan="8" className="py-3 text-muted">No staff accounts found.</td></tr>}
              </tbody>
            </table>
            {resetTarget && (
              <form onSubmit={submitStaffReset} className="mt-5 border border-line rounded p-5 bg-surface max-w-xl">
                <h3 className="font-semibold">Reset password — {resetTarget.FullName || resetTarget.Email} ({resetTarget.RoleName})</h3>
                <p className="text-sm text-muted mt-1">Choose this staff member's real password. It is saved hashed in the database and shown to nobody — hand it to that person only.</p>
                <div className="grid gap-4 mt-4">
                  <label className="block"><span className="label">New password (min 8 characters)</span>
                    <input type="password" required minLength={8} autoComplete="new-password" className="input mt-1" value={resetForm.next} onChange={(e) => setResetForm({ ...resetForm, next: e.target.value })} /></label>
                  <label className="block"><span className="label">Confirm new password</span>
                    <input type="password" required minLength={8} autoComplete="new-password" className="input mt-1" value={resetForm.confirm} onChange={(e) => setResetForm({ ...resetForm, confirm: e.target.value })} /></label>
                </div>
                {resetMsg && <p className="text-sm mt-3 text-error">{resetMsg}</p>}
                <div className="flex gap-3 mt-5">
                  <button type="submit" className="btn-primary" disabled={resetBusy}>{resetBusy ? 'Saving…' : 'Set password'}</button>
                  <button type="button" className="btn-secondary" onClick={() => setResetTarget(null)}>Cancel</button>
                </div>
              </form>
            )}
            {!resetTarget && resetMsg && <p className="text-sm text-success mt-4">{resetMsg}</p>}
            <p className="text-sm text-muted mt-4">
              Roles: Super Admin (all access) · Store Manager (store operations) · Inventory Manager (products & stock) · Order Manager (orders) · Customer Support (customers, read-only orders).
              New staff accounts are created by registering a user and assigning the staff role in the database — there is no self-signup for staff roles.
            </p>
          </div>
        </div>
      )}

      {activeTab === 'settings' && (
        <div className="mt-8">
          <div className="border border-line rounded p-5 bg-surface">
            <h2 className="font-semibold text-lg">Store settings</h2>
            {!apiMode && <p className="text-sm text-muted mt-1">Demo mode — settings are saved on this device only. Start the API to save them to the database.</p>}
            <div className="grid md:grid-cols-2 gap-4 mt-4">
              <label className="block"><span className="label">Store name *</span><input className="input mt-1" value={settings.store_name} onChange={(e) => setSettingsForm({ ...settings, store_name: e.target.value })} /></label>
              <label className="block"><span className="label">Store email</span><input className="input mt-1" type="email" value={settings.store_email} onChange={(e) => setSettingsForm({ ...settings, store_email: e.target.value })} /></label>
              <label className="block"><span className="label">Store phone</span><input className="input mt-1" value={settings.store_phone} onChange={(e) => setSettingsForm({ ...settings, store_phone: e.target.value })} /></label>
              <label className="block"><span className="label">Store address</span><input className="input mt-1" value={settings.store_address} onChange={(e) => setSettingsForm({ ...settings, store_address: e.target.value })} /></label>
              <label className="block"><span className="label">Currency</span>
                <select className="input mt-1" value={settings.currency} onChange={(e) => setSettingsForm({ ...settings, currency: e.target.value })}>
                  {['PKR', 'USD', 'GBP', 'EUR', 'AED'].map((c) => <option key={c}>{c}</option>)}
                </select>
              </label>
              <label className="block"><span className="label">Delivery charge (Rs)</span><input className="input mt-1" type="number" min="0" value={settings.delivery_charge} onChange={(e) => setSettingsForm({ ...settings, delivery_charge: e.target.value })} /></label>
              <label className="block"><span className="label">Free delivery over (Rs)</span><input className="input mt-1" type="number" min="0" value={settings.free_delivery_threshold} onChange={(e) => setSettingsForm({ ...settings, free_delivery_threshold: e.target.value })} /></label>
              <label className="block"><span className="label">Tax rate (%)</span><input className="input mt-1" type="number" min="0" step="0.01" value={settings.tax_rate} onChange={(e) => setSettingsForm({ ...settings, tax_rate: e.target.value })} /></label>
              <label className="block"><span className="label">Return window (days)</span><input className="input mt-1" type="number" min="0" value={settings.return_days} onChange={(e) => setSettingsForm({ ...settings, return_days: e.target.value })} /></label>
              <div className="flex gap-6 items-end pb-2">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!settings.cod_enabled} onChange={(e) => setSettingsForm({ ...settings, cod_enabled: e.target.checked })} />Cash on Delivery</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!settings.online_payment_enabled} onChange={(e) => setSettingsForm({ ...settings, online_payment_enabled: e.target.checked })} />Online payment (sandbox)</label>
              </div>
              <label className="block"><span className="label">Facebook URL</span><input className="input mt-1" value={settings.facebook_url} onChange={(e) => setSettingsForm({ ...settings, facebook_url: e.target.value })} placeholder="https://facebook.com/…" /></label>
              <label className="block"><span className="label">Instagram URL</span><input className="input mt-1" value={settings.instagram_url} onChange={(e) => setSettingsForm({ ...settings, instagram_url: e.target.value })} placeholder="https://instagram.com/…" /></label>
              <label className="block md:col-span-2"><span className="label">Return & refund policy</span><textarea className="input !h-auto py-2 mt-1" rows="3" value={settings.return_policy} onChange={(e) => setSettingsForm({ ...settings, return_policy: e.target.value })} placeholder="e.g. Easy 7-day exchange on unused items with tags…" /></label>
              <label className="block md:col-span-2"><span className="label">Shipping policy</span><textarea className="input !h-auto py-2 mt-1" rows="3" value={settings.shipping_policy} onChange={(e) => setSettingsForm({ ...settings, shipping_policy: e.target.value })} placeholder="e.g. Orders are dispatched within 1–2 working days…" /></label>
              <label className="block md:col-span-2"><span className="label">Privacy policy</span><textarea className="input !h-auto py-2 mt-1" rows="3" value={settings.privacy_policy} onChange={(e) => setSettingsForm({ ...settings, privacy_policy: e.target.value })} /></label>
            </div>
            <button className="btn-primary mt-6" disabled={saving} onClick={saveSettings}>{saving ? 'Saving…' : 'Save settings'}</button>
            {settingsSaved && <span className="text-sm text-success ml-3">Settings saved.</span>}
          </div>
        </div>
      )}
    </div>
  );
}
