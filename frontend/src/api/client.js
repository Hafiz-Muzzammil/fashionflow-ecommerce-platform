// FashionFlow API client — Axios instance for the Express backend.
// Base URL comes from VITE_API_URL (default http://localhost:5000/api).
// The JWT is read from localStorage on every request. A 401 clears the
// token and sends the user to /login — the API is the authority on auth;
// this is only the frontend reacting to it.
import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
// Backend origin (API_URL without the trailing /api) — uploaded images are
// served from here as /images/<file>, not from the Vite dev server.
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');
export const TOKEN_KEY = 'ff-token';

const api = axios.create({
  baseURL: API_URL,
  timeout: 90000, // Render free cold wake can take ~1 min
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      localStorage.removeItem(TOKEN_KEY);
      if (window.location.pathname !== '/login') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// One honest, user-readable message from any API failure. Never surfaces a
// stack trace or raw server internals.
export function apiErrorMessage(err) {
  const data = err?.response?.data;
  if (data?.message) return data.message;
  if (Array.isArray(data?.errors) && data.errors.length) return data.errors[0].message;
  if (err?.code === 'ECONNABORTED') return 'The server took too long to respond. Please try again.';
  if (!err?.response) return 'Cannot reach the FashionFlow API. Check the backend is running.';
  return 'Something went wrong. Please try again.';
}

export default api;
