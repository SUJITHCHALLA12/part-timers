// Express API base: same-origin locally, VITE_API_BASE_URL on Pages/Vercel.
const BASE = import.meta.env.VITE_API_BASE_URL ?? '';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed. Please try again.');
  return data;
}

export const fetchPublicJobs = () => request('/api/jobs/public');
export const sendOtp = (phone) =>
  request('/api/auth/send-otp', { method: 'POST', body: JSON.stringify({ phone }) });
export const verifyOtp = (phone, otp) =>
  request('/api/auth/verify-otp', { method: 'POST', body: JSON.stringify({ phone, otp }) });
