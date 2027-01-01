// WebAuthn ceremony helpers: server options are SimpleWebAuthn JSON
// (base64url strings). Use the native JSON parsers where available and
// convert by hand elsewhere; responses go back as JSON either way.
import {
  passkeyLoginOptions, passkeyLoginVerify, passkeyRegisterOptions,
  passkeyRegisterVerify, passkeySupported,
} from './api.js';

export { passkeySupported };

const b64urlToBuffer = (value) => {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  return Uint8Array.from(binary, (c) => c.charCodeAt(0)).buffer;
};
const bufferToB64url = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  bytes.forEach((b) => { binary += String.fromCharCode(b); });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

function creationOptions(options) {
  if (window.PublicKeyCredential?.parseCreationOptionsFromJSON) {
    return window.PublicKeyCredential.parseCreationOptionsFromJSON(options);
  }
  return {
    ...options,
    challenge: b64urlToBuffer(options.challenge),
    user: { ...options.user, id: b64urlToBuffer(options.user.id) },
    excludeCredentials: (options.excludeCredentials ?? []).map((c) => ({
      ...c, id: b64urlToBuffer(c.id),
    })),
  };
}

function requestOptions(options) {
  if (window.PublicKeyCredential?.parseRequestOptionsFromJSON) {
    return window.PublicKeyCredential.parseRequestOptionsFromJSON(options);
  }
  return {
    ...options,
    challenge: b64urlToBuffer(options.challenge),
    allowCredentials: (options.allowCredentials ?? []).map((c) => ({
      ...c, id: b64urlToBuffer(c.id),
    })),
  };
}

function credentialToJson(credential) {
  if (typeof credential.toJSON === 'function') return credential.toJSON();
  const { response } = credential;
  const json = {
    id: credential.id,
    rawId: bufferToB64url(credential.rawId),
    type: credential.type,
    clientExtensionResults: credential.getClientExtensionResults?.() ?? {},
    response: { clientDataJSON: bufferToB64url(response.clientDataJSON) },
  };
  if (response.attestationObject) {
    json.response.attestationObject = bufferToB64url(response.attestationObject);
    if (typeof response.getTransports === 'function') {
      json.response.transports = response.getTransports();
    }
  }
  if (response.authenticatorData) {
    json.response.authenticatorData = bufferToB64url(response.authenticatorData);
    json.response.signature = bufferToB64url(response.signature);
    json.response.userHandle = response.userHandle
      ? bufferToB64url(response.userHandle) : null;
  }
  return json;
}

/** Friendly text for a cancelled / unsupported device ceremony. */
export function ceremonyError(error) {
  if (error?.name === 'NotAllowedError') {
    return 'The passkey prompt was cancelled or timed out. Try again, or sign in with WhatsApp OTP.';
  }
  if (error?.name === 'InvalidStateError') {
    return 'This device already has a passkey for your account.';
  }
  if (error?.name === 'NotSupportedError' || error?.name === 'SecurityError') {
    return 'Passkeys are not available on this device or browser. Use WhatsApp OTP instead.';
  }
  return error?.message || 'Passkey failed. Please try again.';
}

/** Enrol a passkey for the signed-in user (screen lock / biometric). */
export async function registerPasskey(name) {
  if (!passkeySupported()) throw new Error(ceremonyError({ name: 'NotSupportedError' }));
  const { challenge_id: challengeId, options } = await passkeyRegisterOptions();
  const credential = await navigator.credentials.create({
    publicKey: creationOptions(options),
  });
  if (!credential) throw new Error('No passkey was created. Try again.');
  return passkeyRegisterVerify(challengeId, credentialToJson(credential), name);
}

/**
 * Discoverable passkey sign-in. Returns a session, or
 * { mfa_required, mfa_token } when authenticator two-step is on.
 */
export async function loginWithPasskey() {
  if (!passkeySupported()) throw new Error(ceremonyError({ name: 'NotSupportedError' }));
  const { challenge_id: challengeId, options } = await passkeyLoginOptions();
  const credential = await navigator.credentials.get({
    publicKey: requestOptions(options),
  });
  if (!credential) throw new Error('No passkey was selected. Try again.');
  return passkeyLoginVerify(challengeId, credentialToJson(credential));
}
