// Admin notifications — the bell in the admin dashboard header.
// Backend: backend/routes/notifications.js (staff only). Rows are created
// server-side on new orders, cancellations, returns, new customer
// registrations and new reviews; this wrapper only reads/marks them.
import api from './client';

export const notificationsApi = {
  // Latest 50, newest first.
  list: async () => {
    const { data } = await api.get('/notifications');
    return data;
  },
  // { unread: number } — polled every 30s while the admin page is open.
  unreadCount: async () => {
    const { data } = await api.get('/notifications/unread-count');
    return data;
  },
  markRead: async (id) => {
    const { data } = await api.patch(`/notifications/${id}/read`);
    return data;
  },
  markAllRead: async () => {
    const { data } = await api.patch('/notifications/read-all');
    return data;
  },
};
