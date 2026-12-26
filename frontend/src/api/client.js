import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

const client = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  timeout: 15000,
  headers: { 'X-Requested-With': 'XMLHttpRequest' },
});

const TOKEN_KEY = 'entrymate_access_token';
export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => {
  if (t) localStorage.setItem(TOKEN_KEY, t);
  else localStorage.removeItem(TOKEN_KEY);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('entrymate:token'));
};

client.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshing = null;
client.interceptors.response.use(
  (res) => res,
  async (error) => {
    const original = error.config;
    if (error.response?.status === 401 && !original._retry && !original.url?.includes('/auth/')) {
      original._retry = true;
      try {
        if (!refreshing) {
          refreshing = axios.post(`${API_BASE}/auth/refresh`, {}, {
            withCredentials: true,
            timeout: 15000,
            headers: { 'X-Requested-With': 'XMLHttpRequest' },
          })
            .then((r) => { setToken(r.data.data.accessToken); return r.data.data.accessToken; })
            .finally(() => { refreshing = null; });
        }
        const newToken = await refreshing;
        original.headers.Authorization = `Bearer ${newToken}`;
        return client(original);
      } catch {
        setToken(null);
        if (window.location.pathname !== '/login') window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

const FIELD_LABELS = {
  visitorPhone: 'Mobile number', phone: 'Mobile number', adminPhone: 'Admin mobile number',
  visitorName: 'Visitor name', fullName: 'Full name', companyName: 'Company name',
  email: 'Email', companyEmail: 'Company email', adminEmail: 'Owner email', password: 'Password',
  visitDate: 'Visit date', expectedDeparture: 'Expected departure', gateId: 'Gate',
  hostUserId: 'Host', postalCode: 'Postal code', gstin: 'GSTIN',
};
function formatFieldErrors(errors) {
  return (errors || []).map((e) => {
    const field = e?.field || (Array.isArray(e?.path) ? e.path.join('.') : '');
    const label = FIELD_LABELS[field] || (field ? field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()) : '');
    const msg = e?.message || 'Invalid value';
    return label && !msg.startsWith(`${label}:`) ? `${label}: ${msg}` : msg;
  }).filter(Boolean).join('; ');
}

export function apiErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const data = err?.response?.data;
  const generic = !data?.message || data.message === 'Validation failed';
  if (generic && Array.isArray(data?.errors) && data.errors.length) {
    return formatFieldErrors(data.errors) || fallback;
  }
  return data?.message || err?.message || fallback;
}

export default client;
