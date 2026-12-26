// Coupons — customer validation + admin CRUD (Phase 4 UI).
// Backend: backend/routes/coupons.js. POST /validate checks existence,
// active flag, date window, usage limit and minimum order against the
// real cart subtotal, and returns the server-side discountAmount.
import api from './client';

export const couponsApi = {
  validate: async (code) => {
    const { data } = await api.post('/coupons/validate', { code });
    return data;
  },
  list: async (params = {}) => {
    const { data } = await api.get('/coupons', { params });
    return data;
  },
  create: async (coupon) => {
    const { data } = await api.post('/coupons', coupon);
    return data;
  },
  update: async (id, coupon) => {
    const { data } = await api.put(`/coupons/${id}`, coupon);
    return data;
  },
  deactivate: async (id) => {
    const { data } = await api.delete(`/coupons/${id}`);
    return data;
  },
};
