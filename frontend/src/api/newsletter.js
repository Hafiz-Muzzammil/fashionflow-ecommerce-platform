// Newsletter — public subscribe (no login). Backend: backend/routes/newsletter.js
// POST /api/newsletter { email } — validated + duplicate-safe server-side.
import api from './client';

export const newsletterApi = {
  subscribe: async (email) => {
    const { data } = await api.post('/newsletter', { email });
    return data;
  },
};
