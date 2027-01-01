import { useCallback, useEffect, useState } from 'react';
import {
  closeJob, deleteAccount, editJob, fetchNotifications, fetchRatings,
  fetchUnreadCount, isSignedIn, markAllNotificationsRead,
  markNotificationRead, rateApplication, recordOutcome, repostJob,
  saveJob, unsaveJob,
} from '../api.js';
import { WORK_CATEGORIES } from './Profiles.jsx';
import { disablePush, enablePush, pushState } from '../push.js';
import { initialShiftPayTiming, shiftPayTimingPatch } from '../jobEdit.js';

const whenLabel = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}) : null);

function useLoad(loader, deps = []) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const load = useCallback(async () => {
    if (!navigator.onLine) return setState({ status: 'offline', data: null, error: '' });
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      setState({ status: 'ready', data: await loader(), error: '' });
    } catch (e) {
      setState({
        status: navigator.onLine ? 'error' : 'offline', data: null,
        error: e.message || 'Could not load. Please try again.',
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

function LoadState({ state, empty, children }) {
  if (state.status === 'loading') return <div className="card" role="status">Loading…</div>;
  if (state.status === 'offline') return (
    <div className="card"><p>You are offline.</p><button onClick={state.reload}>Retry</button></div>);
  if (state.status === 'error') return (
    <div className="card"><p>{state.error}</p><button onClick={state.reload}>Retry</button></div>);
  if (empty && !state.data?.length) return <div className="card"><p>{empty}</p></div>;
  return children(state.data);
}

/**
 * Save/unsave toggle. Guests are sent to sign in first; the API rejects
 * saving your own job and that message is shown as-is.
 */
export function SaveButton({ jobId, saved, onToggle, onSignIn }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function toggle() {
    if (!isSignedIn()) { onSignIn?.(); return; }
    setBusy(true); setError('');
    try {
      if (saved) await unsaveJob(jobId); else await saveJob(jobId);
      onToggle?.(!saved);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return (<>
    <button type="button" aria-pressed={Boolean(saved)} disabled={busy} onClick={toggle}>
      {busy ? 'Saving…' : saved ? 'Saved — tap to remove' : 'Save job'}
    </button>
    {error && <span role="alert"> {error}</span>}
  </>);
}

/** Consent-first push opt-in; the prompt only fires on this tap. */
function PushOptIn() {
  const [state, setState] = useState('loading');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const load = useCallback(() => {
    pushState().then(setState).catch(() => setState('off'));
  }, []);
  useEffect(() => { load(); }, [load]);
  async function toggle(on) {
    setBusy(true); setMessage('');
    try {
      if (on) { await enablePush(); setMessage('Push notifications are on for this browser.'); }
      else { await disablePush(); setMessage('Push notifications are off for this browser.'); }
    } catch (e) { setMessage(e.message); }
    load(); setBusy(false);
  }
  const text = {
    loading: 'Checking push notification setup…',
    unsupported: 'Push notifications are not supported in this browser. In-app notifications still work.',
    unconfigured: 'Push notifications are not set up yet. In-app notifications still work.',
    denied: 'Notifications are blocked for this site. Allow them in your browser site settings to turn push on.',
    enabled: 'Push notifications are on for this browser. You can turn them off any time.',
    off: 'Get application and offer updates in this browser, even when the tab is closed. Nothing is sent without your permission.',
  }[state];
  return (
    <div className="card">
      <h3>Push notifications</h3>
      <p>{text}</p>
      {message && <p role="status">{message}</p>}
      {(state === 'off' || state === 'enabled') && (
        <button type="button" className="cta" disabled={busy}
          onClick={() => toggle(state === 'off')}>
          {busy ? 'Saving…' : state === 'off'
            ? 'Turn on push notifications' : 'Turn off push notifications'}
        </button>
      )}
    </div>
  );
}

export function Notifications({ onUnreadChange }) {
  const list = useLoad(() => fetchNotifications(50));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [unread, setUnread] = useState(null);

  const refreshUnread = useCallback(() => {
    fetchUnreadCount().then((n) => { setUnread(n); onUnreadChange?.(n); }).catch(() => {});
  }, [onUnreadChange]);
  useEffect(() => { refreshUnread(); }, [refreshUnread]);

  async function act(key, fn) {
    setBusy(key); setError('');
    try { await fn(); await list.reload(); refreshUnread(); }
    catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }

  return (<>
    <h2>Notifications</h2>
    <PushOptIn />
    {error && <p role="alert">{error}</p>}
    {list.status === 'ready' && (list.data.length > 0 || unread > 0) && (
      <p>{unread > 0 ? `${unread} unread` : 'All caught up'}{' '}
        <button type="button" disabled={busy === 'all' || !unread}
          onClick={() => act('all', markAllNotificationsRead)}>
          {busy === 'all' ? 'Marking…' : 'Mark all read'}
        </button>
        {list.data.length >= 50 && ' Showing your latest 50.'}
      </p>
    )}
    <LoadState state={list}
      empty="No notifications yet. Application and offer updates will appear here.">
      {(items) => items.map((n) => (
        <article className="card" key={n.id}>
          <h3>{n.read_at ? n.title : <strong>{n.title}</strong>}</h3>
          <p>{n.body}</p>
          <p>{whenLabel(n.created_at)}{n.read_at ? '' : ' · Unread'}</p>
          {!n.read_at && (
            <button type="button" disabled={busy === n.id}
              onClick={() => act(n.id, () => markNotificationRead(n.id))}>
              {busy === n.id ? 'Marking…' : 'Mark read'}
            </button>
          )}
        </article>
      ))}
    </LoadState>
  </>);
}

/**
 * Outcome + rating for one hire. Completion can be confirmed by either
 * party; a no-show is employer-only (the API enforces both). Ratings open
 * only after completion, once per party.
 */
export function OutcomeRating({ applicationId, status, userId, isEmployer, onChanged }) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [confirmNoShow, setConfirmNoShow] = useState(false);
  const [score, setScore] = useState(5);
  const [comment, setComment] = useState('');
  const ratings = useLoad(
    () => (status === 'completed' ? fetchRatings(applicationId) : Promise.resolve([])),
    [applicationId, status],
  );

  async function act(key, fn) {
    setBusy(key); setError('');
    try { await fn(); onChanged?.(); }
    catch (e) { setError(e.message); ratings.reload(); }
    finally { setBusy(''); }
  }

  if (status === 'hired') return (<div>
    <p>When the work is done, confirm completion so both of you can rate
      each other.</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="cta" disabled={Boolean(busy)}
      onClick={() => act('completed', () => recordOutcome(applicationId, 'completed'))}>
      {busy === 'completed' ? 'Saving…' : 'Mark work completed'}
    </button>
    {isEmployer && (confirmNoShow ? (<>
      {' '}<span>The worker did not show up? This cannot be undone.</span>{' '}
      <button type="button" disabled={Boolean(busy)}
        onClick={() => act('no_show', () => recordOutcome(applicationId, 'no_show'))}>
        {busy === 'no_show' ? 'Saving…' : 'Yes, mark no-show'}
      </button>{' '}
      <button type="button" disabled={Boolean(busy)}
        onClick={() => setConfirmNoShow(false)}>Cancel</button>
    </>) : (<>
      {' '}<button type="button" disabled={Boolean(busy)}
        onClick={() => setConfirmNoShow(true)}>Worker did not show up</button>
    </>))}
  </div>);

  if (status === 'no_show') return <p>Marked as a no-show. No rating is taken for this hire.</p>;
  if (status !== 'completed') return null;

  const mine = (ratings.data ?? []).find((r) => r.rater_id === userId);
  const theirs = (ratings.data ?? []).find((r) => r.rater_id !== userId);
  const other = isEmployer ? 'worker' : 'employer';
  return (<div>
    <p><strong>Work completed.</strong></p>
    {error && <p role="alert">{error}</p>}
    <LoadState state={ratings}>{() => (<>
      {theirs && <p>The {other} rated you {theirs.score} of 5
        {theirs.comment ? `: “${theirs.comment}”` : ''}</p>}
      {mine ? (
        <p>You rated the {other} {mine.score} of 5
          {mine.comment ? `: “${mine.comment}”` : ''}</p>
      ) : (
        <form onSubmit={(e) => {
          e.preventDefault();
          act('rating', async () => {
            await rateApplication(applicationId, score, comment.trim() || undefined);
            await ratings.reload();
          });
        }}>
          <label>Rate the {other}
            <select value={score} onChange={(e) => setScore(Number(e.target.value))}>
              {[5, 4, 3, 2, 1].map((s) => (
                <option key={s} value={s}>{s} of 5</option>))}
            </select>
          </label>
          <label>Comment (optional)
            <textarea maxLength="280" value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="How was the work?" />
          </label>
          <button type="submit" className="cta" disabled={busy === 'rating'}>
            {busy === 'rating' ? 'Saving…' : 'Send rating'}
          </button>
        </form>
      )}
    </>)}</LoadState>
  </div>);
}

/** Edit an open job. Location is only sent when both coordinates are typed. */
export function EditJobForm({ job, onDone, onCancel }) {
  const [form, setForm] = useState({
    title: job.title, category: job.category, description: job.description ?? '',
    pay: String(job.pay_amount_paise / 100), pay_period: job.pay_period,
    ...initialShiftPayTiming(job),
    area: job.area, headcount: String(job.headcount ?? 1), lat: '', lng: '',
  });
  // Jobs posted before shift/pay-timing existed have none stored;
  // prompt for them, but leaving all three blank keeps the edit
  // unblocked (the API keeps the stored nulls when they are omitted).
  const shiftPayTimingMissing = !job.shift_start_time || !job.pay_timing;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const categories = WORK_CATEGORIES.some(([v]) => v === form.category)
    ? WORK_CATEGORIES : [[form.category, form.category], ...WORK_CATEGORIES];

  async function submit(e) {
    e.preventDefault();
    const pay = Math.round(Number(form.pay) * 100);
    if (form.title.trim().length < 3) return setError('Give the job a title (at least 3 characters).');
    if (!form.area.trim()) return setError('Enter the area where the work is.');
    if (!(pay > 0)) return setError('Enter the pay amount in rupees.');
    const shiftPay = shiftPayTimingPatch(form);
    if (shiftPay.error) return setError(shiftPay.error);
    const patch = {
      title: form.title.trim(), category: form.category,
      description: form.description.trim(), pay_amount_paise: pay,
      pay_period: form.pay_period, area: form.area.trim(),
      headcount: Math.max(1, Math.min(100, Number(form.headcount) || 1)),
      ...shiftPay.patch,
    };
    if (form.lat.trim() || form.lng.trim()) {
      const lat = Number(form.lat); const lng = Number(form.lng);
      if (!form.lat.trim() || !form.lng.trim()
        || !Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)
        || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return setError('Enter both latitude and longitude, or leave both blank to keep the current location.');
      }
      patch.lat = lat; patch.lng = lng;
    }
    setBusy(true); setError('');
    try { await editJob(job.id, patch); onDone?.(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h3>Edit job</h3>
      {error && <p role="alert">{error}</p>}
      <label>Title<input value={form.title} onChange={set('title')} /></label>
      <label>Category<select value={form.category} onChange={set('category')}>
        {categories.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select></label>
      <label>Description<textarea value={form.description} onChange={set('description')} /></label>
      <label>Pay (₹)<input type="number" min="1" value={form.pay} onChange={set('pay')} /></label>
      <label>Per<select value={form.pay_period} onChange={set('pay_period')}>
        {['hour', 'day', 'shift', 'month'].map((p) => <option key={p}>{p}</option>)}
      </select></label>
      <label>Shift starts<input type="time" required={Boolean(job.shift_start_time)}
        value={form.shift_start_time} onChange={set('shift_start_time')} /></label>
      <label>Shift ends<input type="time" required={Boolean(job.shift_end_time)}
        value={form.shift_end_time} onChange={set('shift_end_time')} /></label>
      <label>Pay timing<select value={form.pay_timing} onChange={set('pay_timing')}>
        {!job.pay_timing && <option value="">Not set yet</option>}
        <option value="end_of_shift">At end of shift</option>
        <option value="daily">Daily</option>
        <option value="weekly">Weekly</option>
        <option value="monthly">Monthly</option>
        <option value="on_completion">On completion</option></select></label>
      {shiftPayTimingMissing && (
        <p>Add the shift time and pay timing so workers know when they work
          and when they are paid. Leave them blank only if you are not
          ready to set them yet.</p>)}
      <label>Area<input value={form.area} onChange={set('area')} /></label>
      <label>Workers needed<input type="number" min="1" max="100"
        value={form.headcount} onChange={set('headcount')} /></label>
      <label>New latitude (optional)<input inputMode="decimal" value={form.lat}
        onChange={set('lat')} placeholder="Leave blank to keep location" /></label>
      <label>New longitude (optional)<input inputMode="decimal" value={form.lng}
        onChange={set('lng')} placeholder="Leave blank to keep location" /></label>
      <p>Workers only ever see approximate distance, never the exact location.</p>
      <button className="cta" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>{' '}
      <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
    </form>
  );
}

/** Close (open jobs) or repost (closed jobs), with an inline confirm. */
export function JobLifecycleButtons({ job, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmClose, setConfirmClose] = useState(false);
  async function act(fn) {
    setBusy(true); setError('');
    try { await fn(); onChanged?.(); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); setConfirmClose(false); }
  }
  if (job.status === 'open') return (<>
    {confirmClose ? (<>
      <span>Close this job? Workers will no longer see it. You can repost it later.</span>{' '}
      <button type="button" disabled={busy} onClick={() => act(() => closeJob(job.id))}>
        {busy ? 'Closing…' : 'Yes, close job'}
      </button>{' '}
      <button type="button" disabled={busy} onClick={() => setConfirmClose(false)}>Cancel</button>
    </>) : (
      <button type="button" disabled={busy} onClick={() => setConfirmClose(true)}>
        Close job
      </button>
    )}
    {error && <span role="alert"> {error}</span>}
  </>);
  return (<>
    <button type="button" disabled={busy} onClick={() => act(() => repostJob(job.id))}>
      {busy ? 'Reposting…' : 'Repost as a new open job'}
    </button>
    <span> Applicants do not carry over to the repost.</span>
    {error && <span role="alert"> {error}</span>}
  </>);
}

/**
 * Account deletion. Typing DELETE is the confirmation; the API scrubs the
 * account, closes open jobs, withdraws open applications and revokes
 * sessions, then this browser is signed out.
 */
export function DeleteAccount({ onDeleted }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await deleteAccount();
      if (onDeleted) onDeleted(); else window.location.href = '/';
    } catch (err) { setError(err.message); setBusy(false); }
  }
  return (
    <div className="card">
      <h3>Delete my account</h3>
      <p>Deleting removes your profiles, photos and saved payment details,
        closes your open jobs and withdraws your open applications. It cannot
        be undone. Signing up again with the same number starts a fresh account.</p>
      {!open ? (
        <button type="button" onClick={() => setOpen(true)}>Delete my account</button>
      ) : (
        <form onSubmit={submit}>
          {error && <p role="alert">{error}</p>}
          <label>Type DELETE to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)}
              autoComplete="off" placeholder="DELETE" />
          </label>
          <button type="submit" disabled={busy || typed !== 'DELETE'}>
            {busy ? 'Deleting…' : 'Permanently delete my account'}
          </button>{' '}
          <button type="button" disabled={busy}
            onClick={() => { setOpen(false); setTyped(''); }}>Cancel</button>
        </form>
      )}
    </div>
  );
}
