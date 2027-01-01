// V2 API client. Same-origin on Vercel; VITE_API_BASE_URL elsewhere.
const BASE = import.meta.env.VITE_API_BASE_URL ?? '';
const ACCESS = 'pt_access_token';
const REFRESH = 'pt_refresh_token';
/** Registered push token for this browser (see push.js). */
export const PUSH_TOKEN_KEY = 'pt_push_token';

export const getAccessToken = () => localStorage.getItem(ACCESS);
export const isSignedIn = () => Boolean(localStorage.getItem(REFRESH));

function saveSession(data) {
  if (data.access_token) localStorage.setItem(ACCESS, data.access_token);
  if (data.refresh_token) localStorage.setItem(REFRESH, data.refresh_token);
  return data;
}
export function clearSession() {
  localStorage.removeItem(ACCESS);
  localStorage.removeItem(REFRESH);
  localStorage.removeItem(PUSH_TOKEN_KEY);
}

async function raw(path, options = {}, token) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error?.message || 'Request failed. Please try again.');
    err.status = res.status;
    err.code = data.error?.code;
    throw err;
  }
  return data;
}

let refreshing = null;
async function refreshSession() {
  const refresh = localStorage.getItem(REFRESH);
  if (!refresh) throw new Error('Sign in to continue');
  refreshing ??= raw('/api/v1/auth/refresh', {
    method: 'POST', body: JSON.stringify({ refresh_token: refresh }),
  }).then(saveSession).catch((e) => { clearSession(); throw e; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** Authenticated request; refreshes the access token once on 401. */
export async function authed(path, options = {}) {
  try {
    return await raw(path, options, getAccessToken());
  } catch (e) {
    if (e.status !== 401 || !localStorage.getItem(REFRESH)) throw e;
    await refreshSession();
    return raw(path, options, getAccessToken());
  }
}

export const fetchJobs = async ({ q, category, lat, lng } = {}) => {
  const params = new URLSearchParams({ limit: '50' });
  if (q) params.set('q', q);
  if (category && category !== 'All') params.set('category', category);
  if (lat != null && lng != null) {
    params.set('lat', String(lat)); params.set('lng', String(lng));
    params.set('radius_m', '25000');
  }
  const data = await raw(`/api/v1/jobs?${params}`);
  return data.data ?? [];
};

export const fetchJobsMeta = async () => (await raw('/api/v1/jobs/meta')).data;

export const requestOtp = (phone) => raw('/api/v1/auth/otp/request', {
  method: 'POST', body: JSON.stringify({ phone: `+91${phone}` }),
});
export const verifyOtp = async (phone, code) => saveSession(await raw('/api/v1/auth/otp/verify', {
  method: 'POST', body: JSON.stringify({ phone: `+91${phone}`, code }),
}));
export async function signOut() {
  const refresh = localStorage.getItem(REFRESH);
  // Unregister this browser's push token while still authenticated,
  // so the next account on this browser never gets its pushes.
  const pushToken = localStorage.getItem(PUSH_TOKEN_KEY);
  if (pushToken) await unregisterDeviceToken(pushToken).catch(() => {});
  clearSession();
  if (refresh) {
    await raw('/api/v1/auth/logout', {
      method: 'POST', body: JSON.stringify({ refresh_token: refresh }),
    }).catch(() => {});
  }
}

export const fetchMe = async () => (await authed('/api/v1/auth/me')).user;
export const fetchOnboarding = async () =>
  (await authed('/api/v1/auth/onboarding')).data;
export const saveOnboardingProfile = async (body) =>
  (await authed('/api/v1/auth/onboarding/profile', {
    method: 'PUT', body: JSON.stringify(body),
  })).data;
export const requestEmailOtp = (email) =>
  authed('/api/v1/auth/onboarding/email/request', {
    method: 'POST', body: JSON.stringify({ email }),
  });
export const verifyEmailOtp = async (email, code) =>
  (await authed('/api/v1/auth/onboarding/email/verify', {
    method: 'POST', body: JSON.stringify({ email, code }),
  })).data;
export const completeTour = async () =>
  (await authed('/api/v1/auth/onboarding/tour/complete', {
    method: 'POST', body: JSON.stringify({}),
  })).data;
export const patchProfile = async (patch) =>
  (await authed('/api/v1/profile/me', { method: 'PATCH', body: JSON.stringify(patch) })).data;

/** Switch role to "both" and rotate tokens so the new role takes effect. */
export async function ensureBothRole(user) {
  if (user.role === 'both') return user;
  await patchProfile({ role: 'both' });
  const session = await refreshSession();
  return session.user ?? { ...user, role: 'both' };
}

export const fetchMyApplications = async () =>
  (await authed('/api/v1/applications/me')).data ?? [];
export const fetchSavedJobs = async () =>
  (await authed('/api/v1/me/saved-jobs')).data ?? [];
export const saveJob = async (jobId) =>
  (await authed(`/api/v1/jobs/${jobId}/save`, { method: 'POST' })).data;
export const unsaveJob = async (jobId) =>
  (await authed(`/api/v1/jobs/${jobId}/save`, { method: 'DELETE' })).data;
export const applyToJob = async (jobId) =>
  (await authed(`/api/v1/jobs/${jobId}/applications`, { method: 'POST' })).data;
export const withdrawApplication = async (id) =>
  (await authed(`/api/v1/applications/${id}/withdraw`, { method: 'POST' })).data;

export const fetchMyJobs = async () => (await authed('/api/v1/employer/jobs')).data ?? [];
export const postJob = async (job) =>
  (await authed('/api/v1/jobs', { method: 'POST', body: JSON.stringify(job) })).data;
export const fetchApplicants = async (jobId) =>
  (await authed(`/api/v1/jobs/${jobId}/applications`)).data ?? [];
export const setApplicationStatus = async (id, status) =>
  (await authed(`/api/v1/applications/${id}/status`, {
    method: 'PATCH', body: JSON.stringify({ status }),
  })).data;
/** Worker answers an offer; accepting is what reveals contact details. */
export const respondToOffer = async (id, accept) =>
  (await authed(`/api/v1/applications/${id}/offer/${accept ? 'accept' : 'decline'}`, {
    method: 'POST',
  })).data;
/** Phone of the other party; the API only returns it after acceptance. */
export const fetchApplicationContact = async (id) =>
  (await authed(`/api/v1/applications/${id}/contact`)).data;

export const checkLocation = (signals) =>
  raw('/api/v1/location/check', { method: 'POST', body: JSON.stringify(signals) });

export const fetchJob = async (id) => (await raw(`/api/v1/jobs/${id}`)).data;

const put = async (path, body) =>
  (await authed(path, { method: 'PUT', body: JSON.stringify(body) })).data;
export const fetchQuickStart = async () => (await authed('/api/v1/me/quick-start')).data;
export const saveQuickStart = (body) => put('/api/v1/me/quick-start', body);
export const fetchWorkerProfile = async () =>
  (await authed('/api/v1/me/worker-profile')).data;
export const saveWorkerProfile = (body) => put('/api/v1/me/worker-profile', body);
export const saveAvailability = (slots) => put('/api/v1/me/availability', { slots });
export const fetchEmployerProfile = async () =>
  (await authed('/api/v1/me/employer-profile')).data;
export const saveEmployerProfile = (body) => put('/api/v1/me/employer-profile', body);
export const fetchApplicantProfile = async (applicationId) =>
  (await authed(`/api/v1/applications/${applicationId}/worker-profile`)).data;
export const fetchPublicEmployer = async (employerId) =>
  (await authed(`/api/v1/employers/${employerId}`)).data;
export const reportUser = async (body) =>
  (await authed('/api/v1/reports', { method: 'POST', body: JSON.stringify(body) })).data;
export const blockUser = async (userId) =>
  (await authed(`/api/v1/blocks/${userId}`, { method: 'POST' })).data;
export const unblockUser = async (userId) =>
  (await authed(`/api/v1/blocks/${userId}`, { method: 'DELETE' })).data;
export const fetchBlocks = async () => (await authed('/api/v1/me/blocks')).data ?? [];

/** Upload/change a profile photo (raw image bytes, max 2 MB). */
export async function uploadProfilePhoto(kind, file) {
  const send = (token) => fetch(`${BASE}/api/v1/me/${kind}-profile/photo`, {
    method: 'PUT',
    headers: { 'Content-Type': file.type, Authorization: `Bearer ${token}` },
    body: file,
  });
  let res = await send(getAccessToken());
  if (res.status === 401 && localStorage.getItem(REFRESH)) {
    await refreshSession();
    res = await send(getAccessToken());
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error?.message || 'Photo upload failed. Please try again.');
  return data.data;
}
export const removeProfilePhoto = async (kind) =>
  (await authed(`/api/v1/me/${kind}-profile/photo`, { method: 'DELETE' })).data;
/** Photo bytes need the auth header (worker photos are not public). */
export async function fetchPhotoObjectUrl(photoUrl) {
  const res = await fetch(`${BASE}${photoUrl}`, {
    headers: { Authorization: `Bearer ${getAccessToken()}` },
  });
  if (!res.ok) return null;
  return URL.createObjectURL(await res.blob());
}

export const fetchPaymentDetails = async () =>
  (await authed('/api/v1/me/payout-methods')).data;
export const savePayoutMethod = (body) => put('/api/v1/me/payout-methods', body);
export const deletePayoutMethod = async (id) =>
  (await authed(`/api/v1/me/payout-methods/${id}`, { method: 'DELETE' })).data;
export const saveBillingProfile = (body) => put('/api/v1/me/billing-profile', body);
export const deleteBillingProfile = async () =>
  (await authed('/api/v1/me/billing-profile', { method: 'DELETE' })).data;

/** Push device token for this browser/device (see push.js). */
export const registerDeviceToken = async (token, platform) =>
  (await authed('/api/v1/me/device-tokens', {
    method: 'POST', body: JSON.stringify({ token, platform }),
  })).data;
export const unregisterDeviceToken = async (token) =>
  (await authed('/api/v1/me/device-tokens/unregister', {
    method: 'POST', body: JSON.stringify({ token }),
  })).data;

export const fetchNotifications = async (limit = 50) =>
  (await authed(`/api/v1/notifications?limit=${limit}`)).data ?? [];
export const fetchUnreadCount = async () =>
  (await authed('/api/v1/notifications/unread-count')).data?.unread ?? 0;
export const markNotificationRead = async (id) =>
  (await authed(`/api/v1/notifications/${id}/read`, { method: 'PATCH' })).data;
export const markAllNotificationsRead = async () =>
  (await authed('/api/v1/notifications/read-all', { method: 'POST' })).data;

/** Either party confirms completion; only the employer marks a no-show. */
export const recordOutcome = async (applicationId, outcome) =>
  (await authed(`/api/v1/applications/${applicationId}/outcome`, {
    method: 'POST', body: JSON.stringify({ outcome }),
  })).data;
export const rateApplication = async (applicationId, score, comment) =>
  (await authed(`/api/v1/applications/${applicationId}/rating`, {
    method: 'POST',
    body: JSON.stringify(comment ? { score, comment } : { score }),
  })).data;
export const fetchRatings = async (applicationId) =>
  (await authed(`/api/v1/applications/${applicationId}/ratings`)).data ?? [];

/** Edit is open jobs only; repost clones a closed job as a fresh open one. */
export const editJob = async (jobId, patch) =>
  (await authed(`/api/v1/jobs/${jobId}`, {
    method: 'PATCH', body: JSON.stringify(patch),
  })).data;
export const repostJob = async (jobId) =>
  (await authed(`/api/v1/jobs/${jobId}/repost`, { method: 'POST' })).data;
export const closeJob = async (jobId) =>
  (await authed(`/api/v1/jobs/${jobId}/status`, {
    method: 'PATCH', body: JSON.stringify({ status: 'closed' }),
  })).data;

/** Irreversible. The API requires the literal confirmation and revokes sessions. */
export async function deleteAccount() {
  await authed('/api/v1/auth/me', {
    method: 'DELETE', body: JSON.stringify({ confirm: 'DELETE' }),
  });
  clearSession();
}

/** Messaging opens only for a hired pair; the API enforces it. */
export const fetchConversations = async () =>
  (await authed('/api/v1/conversations')).data ?? [];
export const openConversation = async (applicationId) =>
  (await authed('/api/v1/conversations', {
    method: 'POST', body: JSON.stringify({ application_id: applicationId }),
  })).data;
export const fetchMessages = async (conversationId, cursor) => {
  const params = new URLSearchParams({ limit: '30' });
  if (cursor) params.set('cursor', cursor);
  return (await authed(
    `/api/v1/conversations/${conversationId}/messages?${params}`)).data;
};
export const sendMessage = async (conversationId, body) =>
  (await authed(`/api/v1/conversations/${conversationId}/messages`, {
    method: 'POST', body: JSON.stringify({ body }),
  })).data;
export const markConversationRead = async (conversationId) =>
  (await authed(`/api/v1/conversations/${conversationId}/read`, {
    method: 'PATCH',
  })).data;
export const fetchConversationUnread = async () =>
  (await authed('/api/v1/conversations/unread-count')).data?.unread ?? 0;

/** Expected earnings only; amounts are integer paise. */
export const fetchEarnings = async (cursor) => {
  const params = new URLSearchParams({ limit: '20' });
  if (cursor) params.set('cursor', cursor);
  return (await authed(`/api/v1/me/earnings?${params}`)).data;
};

/**
 * Connects / referral coins.
 * New endpoints may return either the usual { data: ... } envelope or the
 * payload at the top level, so unwrap tolerantly instead of assuming .data.
 */
const unwrap = (res) => res?.data ?? res ?? {};
const postJson = async (path, body) =>
  unwrap(await authed(path, { method: 'POST', body: JSON.stringify(body) }));

/** Balance, coins, own referral code and incoming/outgoing connects. */
export const fetchMyConnects = async () => unwrap(await authed('/api/v1/me/connects'));
/** Redeem someone else's referral code for coins/connects. */
export const redeemReferralCode = (code) =>
  postJson('/api/v1/me/referral/redeem', { code: String(code).trim() });
/** Exchange referral coins for Connects. The rate is decided by the API. */
export const exchangeCoins = (coins) =>
  postJson('/api/v1/me/coins/exchange', { coins: Number(coins) });
/** Coin purchasing plans + whether buying is set up yet. */
export const fetchCoinPlans = async () =>
  unwrap(await authed('/api/v1/me/coins/plans'));
/**
 * Start a coin purchase. Creates a pending order only — coins are
 * credited by the server after the payment provider confirms.
 * Rejects with the API message when purchases are not set up (503).
 */
export const purchaseCoins = (planId) => postJson('/api/v1/me/coins/purchase', {
  plan_id: planId,
  idempotency_key: globalThis.crypto?.randomUUID?.()
    ?? `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
});
/** Clients a worker can send a Connect to. */
export const fetchClients = async () => {
  const data = unwrap(await authed('/api/v1/clients'));
  return Array.isArray(data) ? data : data.clients ?? data.items ?? [];
};
/** Worker sends a Connect to a client; may deduct from the balance. */
export const createConnect = (clientId) =>
  postJson('/api/v1/connects', { client_id: clientId });
/** Client accepts/declines an incoming Connect; worker may cancel a pending one. */
export const setConnectStatus = async (id, status) =>
  unwrap(await authed(`/api/v1/connects/${id}`, {
    method: 'PATCH', body: JSON.stringify({ status }),
  }));

/**
 * Passkeys + authenticator two-step (backend #34). Login calls return
 * either a session (saved here) or { mfa_required, mfa_token } when
 * TOTP is enabled; the caller then collects a code for verifyTotp.
 * OTP never bypasses TOTP.
 */
const post = (path, body) => raw(path, {
  method: 'POST', body: JSON.stringify(body ?? {}),
});
const postAuthed = (path, body) => authed(path, {
  method: 'POST', body: JSON.stringify(body ?? {}),
});
const saveUnlessMfa = (data) => (data.mfa_required ? data : saveSession(data));

export const passkeySupported = () =>
  typeof window !== 'undefined' && Boolean(window.PublicKeyCredential)
  && Boolean(navigator.credentials?.create) && Boolean(navigator.credentials?.get);

export const fetchPasskeys = async () =>
  (await authed('/api/v1/auth/passkeys')).passkeys ?? [];
export const deletePasskey = (id) =>
  authed(`/api/v1/auth/passkeys/${id}`, { method: 'DELETE' });
export const passkeyRegisterOptions = () =>
  postAuthed('/api/v1/auth/passkeys/register/options');
export const passkeyRegisterVerify = async (challengeId, response, name) =>
  (await postAuthed('/api/v1/auth/passkeys/register/verify', {
    challenge_id: challengeId, response, ...(name ? { name } : {}),
  })).passkey;
export const passkeyLoginOptions = () =>
  post('/api/v1/auth/passkeys/login/options');
export const passkeyLoginVerify = async (challengeId, response) =>
  saveUnlessMfa(await post('/api/v1/auth/passkeys/login/verify', {
    challenge_id: challengeId, response,
  }));

export const fetchTotpStatus = () => authed('/api/v1/auth/totp/status');
export const totpSetup = () => postAuthed('/api/v1/auth/totp/setup');
export const totpConfirm = (code) =>
  postAuthed('/api/v1/auth/totp/confirm', { code });
export const totpDisable = (code) =>
  authed('/api/v1/auth/totp', { method: 'DELETE', body: JSON.stringify({ code }) });
export const verifyTotp = async (mfaToken, code) =>
  saveSession(await post('/api/v1/auth/totp/verify', {
    mfa_token: mfaToken, code,
  }));
