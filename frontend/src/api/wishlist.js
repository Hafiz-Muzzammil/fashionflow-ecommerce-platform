// Wishlist — customer only. POST toggles, so the product page needs one call.
// Backend: backend/routes/wishlist.js. Returns { wishlisted, data } where
// data is the updated wishlist (product rows).
import api from './client';

export const wishlistApi = {
  get: async () => {
    const { data } = await api.get('/wishlist');
    return data;
  },
  toggle: async (productId) => {
    const { data } = await api.post('/wishlist', { productId });
    return data;
  },
  remove: async (productId) => {
    const { data } = await api.delete(`/wishlist/${productId}`);
    return data;
  },
};
