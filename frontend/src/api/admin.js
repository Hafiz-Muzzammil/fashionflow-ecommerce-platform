// Admin — dashboard aggregates, sales reports, CSV export, settings,
// staff list, admin product list (incl. unpublished), image upload.
// Backend: backend/routes/admin.js. Every number is a SQL aggregate —
// nothing is hardcoded.
import api, { API_ORIGIN } from './client';

export const adminApi = {
  dashboard: async () => {
    const { data } = await api.get('/admin/dashboard');
    return data;
  },
  salesReport: async (params = {}) => {
    const { data } = await api.get('/admin/reports/sales', { params });
    return data;
  },
  // Returns a Blob so the caller can trigger a download.
  exportCsv: async (params = {}) => {
    const res = await api.get('/admin/reports/export.csv', {
      params,
      responseType: 'blob',
    });
    return res.data;
  },
  settings: async () => {
    const { data } = await api.get('/admin/settings');
    return data;
  },
  updateSettings: async (settings) => {
    const { data } = await api.put('/admin/settings', settings);
    return data;
  },
  // All products, published AND unpublished, for the admin product table.
  listProducts: async (params = {}) => {
    const { data } = await api.get('/admin/products', { params });
    return data;
  },
  // Staff users + roles (Super Admin only on the backend).
  staff: async () => {
    const { data } = await api.get('/admin/staff');
    return data;
  },
  // Super Admin sets a staff member's real password (delivery step).
  resetStaffPassword: async (userId, newPassword) => {
    const { data } = await api.patch(`/admin/staff/${userId}/password`, { newPassword });
    return data;
  },
  // Variant-level inventory (Store Manager / Inventory Manager).
  inventory: async () => {
    const { data } = await api.get('/admin/inventory');
    return data;
  },
  lowStock: async (threshold = 5) => {
    const { data } = await api.get('/admin/inventory/low-stock', { params: { threshold } });
    return data;
  },
  inventoryTransactions: async (params = {}) => {
    const { data } = await api.get('/admin/inventory/transactions', { params });
    return data;
  },
  adjustInventory: async (payload) => {
    const { data } = await api.post('/admin/inventory/adjust', payload);
    return data;
  },
  // Newsletter subscribers (staff only).
  newsletter: async (params = {}) => {
    const { data } = await api.get('/admin/newsletter', { params });
    return data;
  },
  // Local image upload (multer, disk only — free). Pass a File; returns
  // { url } with the URL made absolute against the backend origin, so the
  // image also loads while the storefront runs on the Vite dev server.
  // The returned URL is stored as the product image, exactly like any
  // other imageUrl.
  uploadImage: async (file) => {
    const form = new FormData();
    form.append('image', file);
    const { data } = await api.post('/admin/upload', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    const url = data?.data?.url;
    if (url && !/^https?:\/\//.test(url)) {
      return { ...data, data: { ...data.data, url: `${API_ORIGIN}${url}` } };
    }
    return data;
  },
};
