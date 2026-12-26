// Orders — checkout, tracking, cancel, staff status changes.
// Backend: backend/routes/orders.js. Checkout is one server transaction:
// prices and totals are recomputed from the DB, stock is deducted with
// UPDLOCK, and the X-Idempotency-Key header makes a retried checkout
// return the original order instead of charging stock twice.
import api from './client';

export const ordersApi = {
  create: async (payload, idempotencyKey) => {
    const { data } = await api.post('/orders', payload, {
      headers: idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {},
    });
    return data;
  },
  mine: async (params = {}) => {
    const { data } = await api.get('/orders/mine', { params });
    return data;
  },
  get: async (id) => {
    const { data } = await api.get(`/orders/${id}`);
    return data;
  },
  // Staff list (Store Manager / Order Manager / Super Admin).
  list: async (params = {}) => {
    const { data } = await api.get('/orders', { params });
    return data;
  },
  cancel: async (id) => {
    const { data } = await api.post(`/orders/${id}/cancel`);
    return data;
  },
  updateStatus: async (id, status, notes) => {
    const { data } = await api.put(`/orders/${id}/status`, { status, notes });
    return data;
  },
  returnOrder: async (id, notes) => {
    const { data } = await api.post(`/orders/${id}/return`, { notes });
    return data;
  },
};
