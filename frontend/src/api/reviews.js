// Reviews — customer reviews for purchased products.
// Backend: backend/routes/reviews.js (added in Phase 3 — no review endpoint
// existed before). POST requires a Delivered order containing the product;
// reviews are stored with IsApproved = 0 and appear publicly only after
// an admin approves them. GET returns approved reviews only.
import api from './client';

export const reviewsApi = {
  listForProduct: async (productId) => {
    const { data } = await api.get(`/reviews/product/${productId}`);
    return data;
  },
  create: async ({ productId, orderId, rating, title, comment }) => {
    const { data } = await api.post('/reviews', { productId, orderId, rating, title, comment });
    return data;
  },
};
