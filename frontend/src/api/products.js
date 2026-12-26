// Products + categories.
// Backend: backend/routes/products.js (GET list/detail — search, category,
// size, colour, price range, sorting, pagination all in SQL) and
// backend/routes/categories.js (GET list with product counts, POST create).
// The list rows carry no variants — the detail endpoint does. StoreContext
// enriches list rows with GET /products/:id so size/colour filters,
// quick-add and the admin low-stock table keep working.
// Admin writes (create/update/unpublish) are used by the Admin page;
// images are uploaded first via adminApi.uploadImage and stored as URLs.
import api from './client';

export const productsApi = {
  list: async (params = {}) => {
    const { data } = await api.get('/products', { params });
    return data;
  },
  get: async (id) => {
    const { data } = await api.get(`/products/${id}`);
    return data;
  },
  create: async (product) => {
    const { data } = await api.post('/products', product);
    return data;
  },
  update: async (id, product) => {
    const { data } = await api.put(`/products/${id}`, product);
    return data;
  },
  // Soft-delete: the backend unpublishes the product (orders keep working).
  remove: async (id) => {
    const { data } = await api.delete(`/products/${id}`);
    return data;
  },
  categories: async () => {
    const { data } = await api.get('/categories');
    return data;
  },
  createCategory: async (category) => {
    const { data } = await api.post('/categories', category);
    return data;
  },
};
