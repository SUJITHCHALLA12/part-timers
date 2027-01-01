import { useCallback, useEffect, useState } from 'react';
import {
  deletePasskey, fetchPasskeys, fetchTotpStatus, totpConfirm,
  totpDisable, totpSetup,
} from '../api.js';
import { ceremonyError, passkeySupported, registerPasskey } from '../webauthn.js';

const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric',
}) : 'never');

function useSecurityData() {
  const [state, setState] = useState({
    status: 'loading', passkeys: [], totp: null,
    passkeysUnavailable: false, totpUnavailable: false, error: '',
  });
  const load = useCallback(async () => {
    if (!navigator.onLine) {
      setState((s) => (s.status === 'ready'
        ? { ...s, error: 'You are offline. Changes need a connection.' }
        : { ...s, status: 'offline' }));
      return;
    }
    // Refresh silently once ready: flipping back to 'loading' would
    // unmount the sections and lose one-time state such as the
    // recovery codes shown right after TOTP confirm.
    setState((s) => (s.status === 'ready'
      ? s : { ...s, status: 'loading', error: '' }));
    // Passkeys and TOTP fail closed independently (503) until the owner
    // sets the server env, so load them separately and say which is off.
    // A 503 means "not switched on yet"; anything else is a load error.
    const [passkeys, totp] = await Promise.allSettled([
      fetchPasskeys(), fetchTotpStatus(),
    ]);
    const unavailable = (r) => r.status === 'rejected' && r.reason.status === 503;
    const loadError = (r) => (r.status === 'rejected' && !unavailable(r)
      ? r.reason.message : '');
    setState({
      status: 'ready',
      passkeys: passkeys.status === 'fulfilled' ? passkeys.value : null,
      totp: totp.status === 'fulfilled' ? totp.value : null,
      passkeysUnavailable: unavailable(passkeys),
      totpUnavailable: unavailable(totp),
      error: [loadError(passkeys), loadError(totp)].filter(Boolean).join(' '),
    });
  }, []);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

function Passkeys({ passkeys, unavailable, reload }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const supported = passkeySupported();

  async function add() {
    setBusy('add'); setError(''); setNotice('');
    try {
      await registerPasskey(name.trim() || undefined);
      setName('');
      setNotice('Passkey added. Next time, sign in with your screen lock or fingerprint — no OTP needed.');
      await reload();
    } catch (e) { setError(ceremonyError(e)); }
    finally { setBusy(''); }
  }

  async function remove(passkey) {
    const label = passkey.name || 'this passkey';
    if (!window.confirm(`Remove ${label}? That device will need WhatsApp OTP to sign in again.`)) return;
    setBusy(passkey.id); setError(''); setNotice('');
    try {
      await deletePasskey(passkey.id);
      setNotice('Passkey removed.');
      await reload();
    } catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  return (
    <section className="card" aria-labelledby="passkeys-heading">
      <h3 id="passkeys-heading">Passkeys</h3>
      <p>Sign in with your device screen lock or fingerprint instead of an
        OTP. WhatsApp OTP stays available for recovery.</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {passkeys === null ? (unavailable ? (
        <p>Passkey sign-in is not switched on yet. WhatsApp OTP still works.</p>
      ) : (
        <p>Could not load your passkeys. Check your connection.{' '}
          <button type="button" onClick={reload}>Retry</button></p>
      )) : passkeys.length === 0 ? (
        <p>No passkeys yet. Add one on this device to sign in faster.</p>
      ) : (
        <ul className="security-list">
          {passkeys.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.name || 'Passkey'}</strong>
                {p.backed_up ? ' · synced' : ''}
                <br />
                <small>Added {when(p.created_at)} · last used {when(p.last_used_at)}</small>
              </span>
              <button type="button" disabled={busy === p.id} onClick={() => remove(p)}>
                {busy === p.id ? 'Removing…' : 'Remove'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {supported ? (
        <form onSubmit={(e) => { e.preventDefault(); add(); }}>
          <label htmlFor="passkey-name">Name this device (optional)</label>
          <input id="passkey-name" value={name} maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="My phone" autoComplete="off" />
          <button className="cta" disabled={busy === 'add' || passkeys === null}>
            {busy === 'add' ? 'Waiting for your device…' : 'Add a passkey on this device'}
          </button>
          {busy === 'add' && (
            <p role="status">Confirm with your screen lock or fingerprint.
              On slow networks this can take a few seconds.</p>
          )}
        </form>
      ) : (
        <p>This browser does not support passkeys. You can still sign in
          with WhatsApp OTP, and add a passkey from a supported device.</p>
      )}
    </section>
  );
}

function Totp({ totp, unavailable, reload }) {
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  async function run(action) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  const start = () => run(async () => {
    setSetup(await totpSetup());
    setRecoveryCodes(null);
  });
  const confirm = (e) => {
    e.preventDefault();
    run(async () => {
      const result = await totpConfirm(code.trim());
      setRecoveryCodes(result.recovery_codes ?? []);
      setSetup(null); setCode('');
      setNotice('Authenticator two-step is on.');
      await reload();
    });
  };
  const disable = (e) => {
    e.preventDefault();
    run(async () => {
      await totpDisable(code.trim());
      setCode('');
      setNotice('Authenticator two-step is off.');
      await reload();
    });
  };
  const copy = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} copied.`);
    } catch { setError('Copy failed — select and copy it manually.'); }
  };

  return (
    <section className="card" aria-labelledby="totp-heading">
      <h3 id="totp-heading">Authenticator two-step</h3>
      <p>After OTP or passkey sign-in, enter a code from your authenticator
        app. OTP alone cannot bypass this step.</p>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {recoveryCodes && (
        <div>
          <h4>Save your recovery codes</h4>
          <p>Shown once. Each code works once if you lose your
            authenticator. Keep them somewhere safe, not on this device only.</p>
          <ul className="recovery-codes">
            {recoveryCodes.map((c) => <li key={c}><code>{c}</code></li>)}
          </ul>
          <button type="button" onClick={() => copy(recoveryCodes.join('\n'), 'Recovery codes')}>
            Copy recovery codes
          </button>{' '}
          <button type="button" onClick={() => setRecoveryCodes(null)}>
            I have saved them
          </button>
        </div>
      )}
      {totp === null ? (unavailable ? (
        <p>Authenticator two-step is not switched on yet.</p>
      ) : (
        <p>Could not load two-step settings. Check your connection.{' '}
          <button type="button" onClick={reload}>Retry</button></p>
      )) : totp.enabled ? (
        <>
          <p role="status">Two-step is <strong>on</strong>.
            {' '}{totp.recovery_codes_remaining} recovery code
            {totp.recovery_codes_remaining === 1 ? '' : 's'} left.</p>
          <form onSubmit={disable}>
            <label htmlFor="totp-disable-code">
              Enter a current authenticator or recovery code to turn it off
            </label>
            <input id="totp-disable-code" value={code} autoComplete="one-time-code"
              onChange={(e) => setCode(e.target.value)} placeholder="123456" />
            <button disabled={busy || code.trim().length < 6}>
              {busy ? 'Checking…' : 'Turn off two-step'}
            </button>
          </form>
        </>
      ) : setup ? (
        <>
          <ol>
            <li>Open your authenticator app and add an account.</li>
            <li>Scan this setup link, or type the secret once:
              {' '}<code className="totp-secret">{setup.secret}</code>{' '}
              <button type="button" onClick={() => copy(setup.secret, 'Secret')}>
                Copy secret
              </button>
              <br />
              <a href={setup.otpauth_uri}>Open in authenticator app</a>
            </li>
            <li>Enter the 6-digit code it shows to confirm.</li>
          </ol>
          <form onSubmit={confirm}>
            <label htmlFor="totp-confirm-code">Authenticator code</label>
            <input id="totp-confirm-code" value={code} inputMode="numeric"
              autoComplete="one-time-code" maxLength={6}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              placeholder="123456" />
            <button className="cta" disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : 'Confirm and turn on'}
            </button>{' '}
            <button type="button" disabled={busy}
              onClick={() => { setSetup(null); setCode(''); }}>
              Cancel setup
            </button>
          </form>
        </>
      ) : (
        <button className="cta" disabled={busy} onClick={start}>
          {busy ? 'Starting…' : 'Set up authenticator two-step'}
        </button>
      )}
    </section>
  );
}

export default function Security() {
  const data = useSecurityData();
  return (<>
    <h2>Sign-in security</h2>
    {data.status === 'loading' && (
      <div className="card" role="status">
        Loading your sign-in security… On slow networks this can take a while.
      </div>
    )}
    {data.status === 'offline' && (
      <div className="card">
        <p>You are offline. Passkeys and two-step settings need a connection.</p>
        <button onClick={data.reload}>Retry</button>
      </div>
    )}
    {data.status === 'ready' && (<>
      {data.error && <div className="card" role="alert">{data.error}</div>}
      <Passkeys passkeys={data.passkeys}
        unavailable={data.passkeysUnavailable} reload={data.reload} />
      <Totp totp={data.totp}
        unavailable={data.totpUnavailable} reload={data.reload} />
      <div className="card">
        <h3>Lost your device?</h3>
        <p>Sign in with WhatsApp OTP on a new device, remove the old
          passkey here, then add a new one. If two-step is on, use a
          recovery code after the OTP — OTP alone does not bypass it.</p>
      </div>
    </>)}
  </>);
}
