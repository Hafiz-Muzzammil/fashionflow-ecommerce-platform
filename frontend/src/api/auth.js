// Auth + profile + saved addresses.
// Backend: backend/routes/auth.js — POST /api/auth/register, /login,
// GET /me, POST /change-password, PUT /profile, /addresses CRUD.
// Note the two user shapes the backend returns: register returns
// { UserId, Email, RoleName, CustomerId } (capital keys), login returns
// { userId, fullName, email, role, customerId }. Both are normalised in
// StoreContext, not here.
import api, { TOKEN_KEY } from './client';

export const authApi = {
  register: async ({ fullName, email, phone, password }) => {
    const { data } = await api.post('/auth/register', { fullName, email, phone, password });
    return data;
  },
  login: async (email, password) => {
    const { data } = await api.post('/auth/login', { email, password });
    return data;
  },
  me: async () => {
    const { data } = await api.get('/auth/me');
    return data;
  },
  changePassword: async (currentPassword, newPassword) => {
    const { data } = await api.post('/auth/change-password', { currentPassword, newPassword });
    return data;
  },
  updateProfile: async ({ fullName, phone }) => {
    const { data } = await api.put('/auth/profile', { fullName, phone });
    return data;
  },
  listAddresses: async () => {
    const { data } = await api.get('/auth/addresses');
    return data;
  },
  createAddress: async (address) => {
    const { data } = await api.post('/auth/addresses', address);
    return data;
  },
  updateAddress: async (id, address) => {
    const { data } = await api.put(`/auth/addresses/${id}`, address);
    return data;
  },
  deleteAddress: async (id) => {
    const { data } = await api.delete(`/auth/addresses/${id}`);
    return data;
  },
};

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
