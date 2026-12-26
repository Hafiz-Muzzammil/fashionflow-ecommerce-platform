// Cart — per-customer, persisted in SQL Server (Carts / CartItems).
// Backend: backend/routes/cart.js. Every call returns the full cart
// ({ items, subtotal, itemCount }) so the frontend never computes cart
// totals from stale local data.
import api from './client';

export const cartApi = {
  get: async () => {
    const { data } = await api.get('/cart');
    return data;
  },
  add: async (variantId, quantity = 1) => {
    const { data } = await api.post('/cart/items', { variantId, quantity });
    return data;
  },
  updateQty: async (cartItemId, quantity) => {
    const { data } = await api.put(`/cart/items/${cartItemId}`, { quantity });
    return data;
  },
  remove: async (cartItemId) => {
    const { data } = await api.delete(`/cart/items/${cartItemId}`);
    return data;
  },
  clear: async () => {
    const { data } = await api.delete('/cart');
    return data;
  },
};
