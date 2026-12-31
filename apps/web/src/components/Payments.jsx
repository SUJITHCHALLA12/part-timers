import { useCallback, useEffect, useState } from 'react';
import {
  deleteBillingProfile, deletePayoutMethod, fetchPaymentDetails,
  saveBillingProfile, savePayoutMethod,
} from '../api.js';

const COMING_SOON = 'Payments are coming soon. Save your details now and '
  + 'we will ask you to confirm them with our payment provider before '
  + 'the first payout. Nothing is charged or paid out yet.';
const FEE_NOTE = 'How fees will work is still being finalised and will be '
  + 'confirmed before payments launch. No fee is charged today.';
const PRIVACY = 'Only you can see these details. Employers and workers '
  + 'never see them. We store only a masked version (for example '
  + 'te***@okbank or ••••1234), never your full bank account or card '
  + 'number. Deleting your account deletes these details too.';

export default function PaymentDetails() {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const [notice, setNotice] = useState('');
  const [type, setType] = useState('upi');
  const [form, setForm] = useState({ holder_name: '', upi_id: '', bank_last4: '', ifsc: '' });
  const [billing, setBilling] = useState({ billing_name: '', gstin: '' });
  const [clearGstin, setClearGstin] = useState(false);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    if (!navigator.onLine) return setState({ status: 'offline', data: null, error: '' });
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      const data = await fetchPaymentDetails();
      setState({ status: 'ready', data, error: '' });
      setClearGstin(false);
      if (data.billing) {
        setBilling({ billing_name: data.billing.billing_name, gstin: '' });
      }
    } catch (e) {
      setState({ status: navigator.onLine ? 'error' : 'offline', data: null,
        error: e.message || 'Could not load payment details.' });
    }
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const run = async (fn, done) => {
    setBusy(true); setNotice('');
    try { await fn(); setNotice(done); await reload(); }
    catch (e) { setNotice(e.message || 'Something went wrong. Please try again.'); }
    finally { setBusy(false); }
  };

  const submitMethod = (e) => {
    e.preventDefault();
    const body = type === 'upi'
      ? { type, holder_name: form.holder_name, upi_id: form.upi_id }
      : { type, holder_name: form.holder_name, bank_last4: form.bank_last4,
          ifsc: form.ifsc.toUpperCase() };
    run(() => savePayoutMethod(body), 'Payout method saved (masked).');
  };
  const submitBilling = (e) => {
    e.preventDefault();
    const body = { billing_name: billing.billing_name,
      ...(clearGstin ? { clear_gstin: true }
        : billing.gstin ? { gstin: billing.gstin.toUpperCase() } : {}) };
    run(() => saveBillingProfile(body),
      clearGstin ? 'Billing details saved. Saved GSTIN removed.'
        : 'Billing details saved.');
  };

  if (state.status === 'loading') return <div className="card skeleton" aria-busy="true" />;
  if (state.status !== 'ready') {
    return (
      <div className="card">
        <p>{state.status === 'offline'
          ? 'You are offline. Payment details need a connection.'
          : state.error}</p>
        <button type="button" onClick={reload}>Retry</button>
      </div>
    );
  }
  const { payout_methods: methods, billing: savedBilling } = state.data;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <h2>Payment details</h2>
      <div className="card">
        <p><strong>Coming soon.</strong> {COMING_SOON}</p>
        <p>{FEE_NOTE}</p>
        <p>{PRIVACY}</p>
        {notice && <p role="status">{notice}</p>}
      </div>

      <div className="card">
        <h3>How you get paid (workers)</h3>
        {methods.length === 0
          ? <p>No payout method saved yet. Add one below so you are ready
            when payouts launch.</p>
          : methods.map((m) => (
            <p key={m.id}>
              <strong>{m.type === 'upi' ? 'UPI' : 'Bank'}</strong> {m.masked}
              {m.ifsc ? ` · ${m.ifsc}` : ''} · {m.holder_name}
              {m.is_default ? ' · Default' : ''}
              {' · '}{m.verification_status === 'verified'
                ? 'Verified' : 'Verification pending'}
              {' '}
              <button type="button" disabled={busy}
                onClick={() => run(() => deletePayoutMethod(m.id), 'Removed.')}>
                Remove
              </button>
            </p>
          ))}
        <form onSubmit={submitMethod}>
          <div className="chips" role="group" aria-label="Payout type">
            <button type="button" aria-pressed={type === 'upi'}
              onClick={() => setType('upi')}>UPI</button>
            <button type="button" aria-pressed={type === 'bank'}
              onClick={() => setType('bank')}>Bank account</button>
          </div>
          <label>Account holder name
            <input required minLength={2} maxLength={80} value={form.holder_name}
              onChange={set('holder_name')} autoComplete="name" />
          </label>
          {type === 'upi' ? (
            <label>UPI ID
              <input required value={form.upi_id} onChange={set('upi_id')}
                placeholder="yourname@bank" autoComplete="off" />
            </label>
          ) : (
            <>
              <label>Last 4 digits of account number
                <input required inputMode="numeric" pattern="[0-9]{4}" maxLength={4}
                  value={form.bank_last4} onChange={set('bank_last4')}
                  autoComplete="off" />
              </label>
              <p>Only the last 4 digits — never enter your full account
                number here. You will confirm the full number later on
                the payment provider&apos;s own screen.</p>
              <label>IFSC code
                <input required maxLength={11} value={form.ifsc}
                  onChange={set('ifsc')} placeholder="SBIN0123456"
                  autoComplete="off" />
              </label>
            </>
          )}
          <button className="cta" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save payout method'}
          </button>
        </form>
      </div>

      <div className="card">
        <h3>Billing details (employers)</h3>
        {savedBilling && (
          <p>Saved: {savedBilling.billing_name}
            {savedBilling.gstin_masked ? ` · GSTIN ${savedBilling.gstin_masked}` : ''}
            {' · '}{savedBilling.verification_status === 'verified'
              ? 'Verified' : 'Verification pending'}
            {' '}
            <button type="button" disabled={busy}
              onClick={() => run(deleteBillingProfile, 'Billing details removed.')}>
              Remove
            </button>
          </p>
        )}
        <form onSubmit={submitBilling}>
          <label>Billing name (person or business)
            <input required minLength={2} maxLength={120}
              value={billing.billing_name}
              onChange={(e) => setBilling({ ...billing, billing_name: e.target.value })} />
          </label>
          <label>GSTIN (optional, for GST invoices)
            <input maxLength={15} value={billing.gstin} disabled={clearGstin}
              onChange={(e) => setBilling({ ...billing, gstin: e.target.value })}
              placeholder="27ABCDE1234F1Z5" autoComplete="off" />
          </label>
          {savedBilling?.gstin_masked && (
            <label>
              <input type="checkbox" checked={clearGstin}
                onChange={(e) => {
                  setClearGstin(e.target.checked);
                  if (e.target.checked) setBilling({ ...billing, gstin: '' });
                }} />
              {' '}Remove saved GSTIN ({savedBilling.gstin_masked})
            </label>
          )}
          <button className="cta" type="submit" disabled={busy}>
            {busy ? 'Saving…' : 'Save billing details'}
          </button>
        </form>
        <h4>Receipts</h4>
        <p>No receipts yet. Receipts will appear here once payments launch
          and you pay for a completed job through Part-Timers.</p>
      </div>
    </>
  );
}
