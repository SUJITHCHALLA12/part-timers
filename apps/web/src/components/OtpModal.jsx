import { useEffect, useRef, useState } from 'react';
import {
  completeTour, fetchOnboarding, passkeySupported, requestEmailOtp,
  requestOtp, saveOnboardingProfile, verifyEmailOtp, verifyOtp, verifyTotp,
} from '../api.js';
import { ceremonyError, loginWithPasskey } from '../webauthn.js';

const MODE_KEY = 'pt_dashboard_mode';
const TOUR = {
  worker: [
    ['Find work near you', 'Browse nearby or all jobs, check pay, area and timings, then apply.'],
    ['Connect with clients', 'Use Connects to reach clients, and earn coins by referring friends.'],
    ['Track everything', 'Applications, messages and earnings live in your worker dashboard.'],
  ],
  client: [
    ['Post a job', 'Add title, pay, area and shift timings from your client dashboard.'],
    ['Select applicants', 'Review who applied, shortlist, and choose who to hire.'],
    ['Message safely', 'Chat after hiring — phone numbers stay private until then.'],
  ],
};

export default function OtpModal({ open, onClose, onSignedIn, mode, onModeChange }) {
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [mfaToken, setMfaToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState({
    first_name: '', last_name: '', date_of_birth: '',
    qualification: '', current_role: '',
  });
  const [email, setEmail] = useState('');
  const [emailCode, setEmailCode] = useState('');
  const [tourPage, setTourPage] = useState(0);
  const phoneRef = useRef(null);
  const otpRef = useRef(null);
  const mfaRef = useRef(null);
  const loginMode = mode === 'client' ? 'client' : 'worker';

  useEffect(() => { if (open) phoneRef.current?.focus(); }, [open]);
  useEffect(() => { if (open && step === 'otp') otpRef.current?.focus(); }, [open, step]);
  useEffect(() => { if (open && step === 'mfa') mfaRef.current?.focus(); }, [open, step]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);
  if (!open) return null;

  const offline = () => !navigator.onLine
    && (setError('You are offline. Check your connection and try again.'), true);

  function chooseMode(next) {
    try { localStorage.setItem(MODE_KEY, next); } catch { /* private mode */ }
    onModeChange?.(next);
    setError('');
  }

  // After phone OTP / passkey / TOTP: new signups finish profile,
  // Gmail verification and the quick tour before the dashboard.
  async function finish(data) {
    if (data.mfa_required) {
      setMfaToken(data.mfa_token);
      setMfaCode('');
      setStep('mfa');
      setBusy(false);
      return;
    }
    setUser(data.user);
    try {
      const state = await fetchOnboarding();
      if (state.next_step === 'done') { onSignedIn(data.user); return; }
      setProfile({
        first_name: state.first_name ?? '', last_name: state.last_name ?? '',
        date_of_birth: state.date_of_birth ?? '',
        qualification: state.qualification ?? '',
        current_role: state.current_role ?? '',
      });
      if (state.email) setEmail(state.email);
      setStep(state.next_step === 'email' ? 'email'
        : state.next_step === 'tour' ? 'tour' : 'profile');
      setBusy(false);
    } catch {
      // Onboarding check unavailable: never trap a signed-in user.
      onSignedIn(data.user);
    }
  }

  async function handlePasskey() {
    if (offline()) return;
    setBusy(true); setError('');
    try { await finish(await loginWithPasskey()); }
    catch (err) { setError(ceremonyError(err)); setBusy(false); }
  }

  async function handleMfa(e) {
    e.preventDefault();
    if (mfaCode.trim().length < 6) {
      return setError('Enter the 6-digit authenticator code, or a recovery code.');
    }
    if (offline()) return;
    setBusy(true); setError('');
    try { await finish(await verifyTotp(mfaToken, mfaCode.trim())); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  async function handleSend(e) {
    e?.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit mobile number.');
    if (offline()) return;
    setBusy(true); setError('');
    try {
      await requestOtp(phone);
      setStep('otp');
      setCooldown(30);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function handleVerify(e) {
    e.preventDefault();
    if (!/^\d{6}$/.test(otp)) return setError('Enter the 6-digit OTP.');
    if (offline()) return;
    setBusy(true); setError('');
    try { await finish(await verifyOtp(phone, otp)); }
    catch (err) { setError(err.message); setBusy(false); }
  }

  async function handleProfile(e) {
    e.preventDefault();
    if (!profile.qualification.trim() && !profile.current_role.trim()) {
      return setError('Add your qualification or current role.');
    }
    if (offline()) return;
    setBusy(true); setError('');
    try {
      await saveOnboardingProfile(profile);
      setStep('email');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function handleEmailSend(e) {
    e?.preventDefault();
    if (!/^[^\s@]+@gmail\.com$/i.test(email.trim())) {
      return setError('Enter a Gmail address.');
    }
    if (offline()) return;
    setBusy(true); setError('');
    try {
      await requestEmailOtp(email.trim().toLowerCase());
      setStep('emailOtp');
      setCooldown(30);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function handleEmailVerify(e) {
    e.preventDefault();
    if (!/^\d{6}$/.test(emailCode)) return setError('Enter the 6-digit code.');
    if (offline()) return;
    setBusy(true); setError('');
    try {
      await verifyEmailOtp(email.trim().toLowerCase(), emailCode);
      setTourPage(0);
      setStep('tour');
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  async function finishTour() {
    setBusy(true); setError('');
    try { await completeTour(); } catch { /* tour never blocks entry */ }
    onSignedIn(user);
  }

  const changeNumber = () => { setStep('phone'); setOtp(''); setError(''); setCooldown(0); };
  const field = (key) => ({
    value: profile[key],
    onChange: (e) => { setProfile({ ...profile, [key]: e.target.value }); setError(''); },
  });
  const titles = {
    phone: loginMode === 'client' ? 'Log in as a client' : 'Log in as a worker',
    otp: 'Verify your mobile number',
    mfa: 'Authenticator code',
    profile: 'Tell us about you',
    email: 'Add your Gmail',
    emailOtp: 'Verify your Gmail',
    tour: 'Quick tour',
  };
  const tour = TOUR[loginMode];

  return (
    <div className="modal d-block" role="dialog" aria-modal="true" aria-label={titles[step]}>
      <div className="modal-backdrop show" onClick={() => { if (!busy) onClose(); }} />
      <div className="modal-dialog modal-dialog-centered relative z-10">
        <div className="modal-content">
          <div className="modal-header">
            <h2 className="modal-title h5">{titles[step]}</h2>
            <button type="button" className="btn-close" aria-label="Close" disabled={busy} onClick={onClose} />
          </div>
          <div className="modal-body">
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            {step === 'phone' ? (
              <form onSubmit={handleSend}>
                <label className="form-label" htmlFor="otp-phone">WhatsApp mobile number</label>
                <div className="input-group">
                  <span className="input-group-text">+91</span>
                  <input id="otp-phone" ref={phoneRef} className="form-control" type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '')); setError(''); }} placeholder="9876543210" />
                </div>
                <button className="btn btn-primary w-100 mt-3" disabled={busy || phone.length !== 10}>{busy ? 'Please wait…' : 'Send OTP on WhatsApp'}</button>
                {passkeySupported() && (<>
                  <p className="text-center text-secondary mt-3 mb-2">or</p>
                  <button type="button" className="btn btn-outline-primary w-100"
                    disabled={busy} onClick={handlePasskey}>
                    {busy ? 'Waiting for your device…' : 'Sign in with a passkey'}
                  </button>
                </>)}
                <p className="text-center mt-3 mb-0">
                  {loginMode === 'worker' ? (
                    <a href="#login-as-client" onClick={(e) => { e.preventDefault(); chooseMode('client'); }}>
                      Log in as a client
                    </a>
                  ) : (
                    <a href="#login-as-worker" onClick={(e) => { e.preventDefault(); chooseMode('worker'); }}>
                      Log in as a worker
                    </a>
                  )}
                </p>
              </form>
            ) : step === 'mfa' ? (
              <form onSubmit={handleMfa}>
                <p className="text-secondary">
                  Two-step verification is on for this account. Enter the
                  code from your authenticator app, or one recovery code.
                  This step expires in 5 minutes.
                </p>
                <label className="form-label" htmlFor="mfa-code">
                  Authenticator or recovery code
                </label>
                <input id="mfa-code" ref={mfaRef} className="form-control tracking-widest"
                  autoComplete="one-time-code" maxLength={20} value={mfaCode}
                  onChange={(e) => { setMfaCode(e.target.value); setError(''); }}
                  placeholder="123456" />
                <button className="btn btn-primary w-100 mt-3"
                  disabled={busy || mfaCode.trim().length < 6}>
                  {busy ? 'Verifying…' : 'Verify & sign in'}
                </button>
                <button type="button" className="btn btn-link w-100"
                  onClick={changeNumber} disabled={busy}>
                  Start again
                </button>
              </form>
            ) : step === 'profile' ? (
              <form onSubmit={handleProfile}>
                <p className="text-secondary">Mobile number verified. A few details to finish signing up.</p>
                <label className="form-label" htmlFor="su-first">First name</label>
                <input id="su-first" className="form-control" autoComplete="given-name" required maxLength={60} {...field('first_name')} />
                <label className="form-label mt-2" htmlFor="su-last">Last name</label>
                <input id="su-last" className="form-control" autoComplete="family-name" required maxLength={60} {...field('last_name')} />
                <label className="form-label mt-2" htmlFor="su-dob">Date of birth</label>
                <input id="su-dob" className="form-control" type="date" autoComplete="bday" required {...field('date_of_birth')} />
                <label className="form-label mt-2" htmlFor="su-qual">Qualification</label>
                <input id="su-qual" className="form-control" maxLength={120} placeholder="e.g. BSc, ITI, 12th pass" {...field('qualification')} />
                <label className="form-label mt-2" htmlFor="su-role">Current role</label>
                <input id="su-role" className="form-control" maxLength={120} placeholder="e.g. Student, shop helper, homemaker" {...field('current_role')} />
                <p className="text-secondary mt-1">Add your qualification or current role (either one).</p>
                <button className="btn btn-primary w-100 mt-3" disabled={busy}>
                  {busy ? 'Saving…' : 'Continue'}
                </button>
                <button type="button" className="btn btn-link w-100" disabled={busy}
                  onClick={() => onSignedIn(user)}>
                  Finish later
                </button>
              </form>
            ) : step === 'email' ? (
              <form onSubmit={handleEmailSend}>
                <p className="text-secondary">Add your Gmail — we will send a 6-digit code to verify it.</p>
                <label className="form-label" htmlFor="su-email">Gmail address</label>
                <input id="su-email" className="form-control" type="email" autoComplete="email"
                  required value={email} placeholder="you@gmail.com"
                  onChange={(e) => { setEmail(e.target.value); setError(''); }} />
                <button className="btn btn-primary w-100 mt-3" disabled={busy}>
                  {busy ? 'Sending…' : 'Send verification code'}
                </button>
                <button type="button" className="btn btn-link w-100" disabled={busy}
                  onClick={() => onSignedIn(user)}>
                  Finish later
                </button>
              </form>
            ) : step === 'emailOtp' ? (
              <form onSubmit={handleEmailVerify}>
                <p className="text-secondary">Code sent to {email}</p>
                <label className="form-label" htmlFor="su-email-code">Verification code</label>
                <input id="su-email-code" className="form-control tracking-widest" inputMode="numeric"
                  autoComplete="one-time-code" maxLength={6} value={emailCode}
                  onChange={(e) => { setEmailCode(e.target.value.replace(/\D/g, '')); setError(''); }}
                  placeholder="123456" />
                <button className="btn btn-primary w-100 mt-3" disabled={busy || emailCode.length !== 6}>
                  {busy ? 'Verifying…' : 'Verify Gmail'}
                </button>
                <button type="button" className="btn btn-link w-100" onClick={handleEmailSend} disabled={busy || cooldown > 0}>
                  {cooldown > 0 ? `Resend code (${cooldown}s)` : 'Resend code'}
                </button>
                <button type="button" className="btn btn-link w-100" disabled={busy}
                  onClick={() => { setStep('email'); setEmailCode(''); setError(''); }}>
                  Change Gmail
                </button>
              </form>
            ) : step === 'tour' ? (
              <div>
                <p className="text-secondary">Step {tourPage + 1} of {tour.length}</p>
                <h3 className="h5">{tour[tourPage][0]}</h3>
                <p>{tour[tourPage][1]}</p>
                {tourPage < tour.length - 1 ? (
                  <button type="button" className="btn btn-primary w-100 mt-3"
                    onClick={() => setTourPage(tourPage + 1)}>Next</button>
                ) : (
                  <button type="button" className="btn btn-primary w-100 mt-3"
                    disabled={busy} onClick={finishTour}>
                    {busy ? 'Please wait…' : 'Go to my dashboard'}
                  </button>
                )}
                <button type="button" className="btn btn-link w-100" disabled={busy}
                  onClick={finishTour}>
                  Skip tour
                </button>
              </div>
            ) : (
              <form onSubmit={handleVerify}>
                <p className="text-secondary">Code sent on WhatsApp to +91 {phone}</p>
                <label className="form-label" htmlFor="otp-code">One-time password</label>
                <input id="otp-code" ref={otpRef} className="form-control tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '')); setError(''); }} placeholder="123456" />
                <button className="btn btn-primary w-100 mt-3" disabled={busy || otp.length !== 6}>{busy ? 'Verifying…' : 'Verify & continue'}</button>
                <button type="button" className="btn btn-link w-100" onClick={handleSend} disabled={busy || cooldown > 0}>
                  {cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Resend OTP'}
                </button>
                <button type="button" className="btn btn-link w-100" onClick={changeNumber} disabled={busy}>Change number</button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
