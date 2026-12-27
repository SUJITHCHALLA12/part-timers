// Express API base: same-origin locally, VITE_API_BASE_URL on Pages/Vercel.
const BASE = import.meta.env.VITE_API_BASE_URL ?? '';

async function request(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed. Please try again.');
  return data;
}

export const fetchPublicJobs = () => request('/api/jobs/public');
export const sendOtp = (phone) =>
  request('/api/otp/send', { method: 'POST', body: JSON.stringify({ phone }) });
export const verifyOtp = (phone, code) =>
  request('/api/otp/verify', { method: 'POST', body: JSON.stringify({ phone, code }) });

export const checkLocation = (signals) =>
  request('/api/v1/location/check', { method: 'POST', body: JSON.stringify(signals) });
