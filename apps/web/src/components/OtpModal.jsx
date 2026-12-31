import { useEffect, useRef, useState } from 'react';
import { requestOtp, verifyOtp } from '../api.js';

export default function OtpModal({ open, onClose, onSignedIn }) {
  const [phone, setPhone] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState('phone');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const phoneRef = useRef(null);
  const otpRef = useRef(null);

  useEffect(() => { if (open) phoneRef.current?.focus(); }, [open]);
  useEffect(() => { if (open && step === 'otp') otpRef.current?.focus(); }, [open, step]);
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

  async function handleSend(e) {
    e?.preventDefault();
    if (!/^[6-9]\d{9}$/.test(phone)) return setError('Enter a valid 10-digit mobile number.');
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
    setBusy(true); setError('');
    try {
      const data = await verifyOtp(phone, otp);
      if (data.mfa_required) {
        setBusy(false);
        return setError('This account has an authenticator step that is not available on the website yet. Sign in from the app.');
      }
      onSignedIn(data.user);
    } catch (err) { setError(err.message); setBusy(false); }
  }

  const changeNumber = () => { setStep('phone'); setOtp(''); setError(''); setCooldown(0); };

  return (
    <div className="modal d-block" role="dialog" aria-modal="true" aria-label="Sign in with OTP">
      <div className="modal-backdrop show" onClick={() => { if (!busy) onClose(); }} />
      <div className="modal-dialog modal-dialog-centered relative z-10">
        <div className="modal-content">
          <div className="modal-header">
            <h2 className="modal-title h5">Sign in with OTP</h2>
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
                <button className="btn btn-primary w-100 mt-3" disabled={busy || phone.length !== 10}>{busy ? 'Sending…' : 'Send OTP on WhatsApp'}</button>
              </form>
            ) : (
              <form onSubmit={handleVerify}>
                <p className="text-secondary">Code sent on WhatsApp to +91 {phone}</p>
                <label className="form-label" htmlFor="otp-code">One-time password</label>
                <input id="otp-code" ref={otpRef} className="form-control tracking-widest" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otp} onChange={(e) => { setOtp(e.target.value.replace(/\D/g, '')); setError(''); }} placeholder="123456" />
                <button className="btn btn-primary w-100 mt-3" disabled={busy || otp.length !== 6}>{busy ? 'Verifying…' : 'Verify & sign in'}</button>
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
