// Customers (CRM) — staff only (Store Manager / Customer Support;
// Super Admin bypasses). Totals are live SQL aggregates in the backend.
// Backend: backend/routes/customers.js. The customer-detail UI lands in
// Phase 4; these wrappers are ready for it.
import api from './client';

export const customersApi = {
  list: async (params = {}) => {
    const { data } = await api.get('/customers', { params });
    return data;
  },
  get: async (id) => {
    const { data } = await api.get(`/customers/${id}`);
    return data;
  },
  setStatus: async (id, isActive) => {
    const { data } = await api.put(`/customers/${id}/status`, { isActive });
    return data;
  },
};
