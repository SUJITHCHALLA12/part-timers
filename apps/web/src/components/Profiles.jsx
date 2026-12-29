import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  blockUser, fetchApplicantProfile, fetchBlocks, fetchEmployerProfile,
  fetchPhotoObjectUrl, fetchPublicEmployer, fetchQuickStart, fetchWorkerProfile,
  removeProfilePhoto, reportUser, saveAvailability, saveEmployerProfile,
  saveQuickStart, saveWorkerProfile, unblockUser, uploadProfilePhoto,
} from '../api.js';

export const WORK_CATEGORIES = [
  ['delivery', 'Delivery'], ['cleaning', 'Cleaning'], ['cooking', 'Cooking / kitchen'],
  ['shop_helper', 'Shop helper'], ['tutoring', 'Tutoring'], ['farm', 'Farm work'],
  ['construction', 'Construction helper'], ['event', 'Event help'],
  ['driving', 'Driving'], ['care', 'Care help'], ['other', 'Other'],
];
export const LANGUAGES = [
  ['english', 'English'], ['hindi', 'Hindi'], ['telugu', 'Telugu'],
  ['tamil', 'Tamil'], ['kannada', 'Kannada'], ['malayalam', 'Malayalam'],
  ['marathi', 'Marathi'], ['bengali', 'Bengali'], ['gujarati', 'Gujarati'],
  ['punjabi', 'Punjabi'], ['odia', 'Odia'], ['urdu', 'Urdu'], ['other', 'Other'],
];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SLOTS = [['morning', 'Morning'], ['afternoon', 'Afternoon'],
  ['evening', 'Evening'], ['night', 'Night']];
const label = (list, value) => list.find(([v]) => v === value)?.[1] ?? value;

function useProfile(loader) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const reload = useCallback(async () => {
    if (!navigator.onLine) return setState({ status: 'offline', data: null, error: '' });
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try { setState({ status: 'ready', data: await loader(), error: '' }); }
    catch (e) {
      setState({ status: navigator.onLine ? 'error' : 'offline', data: null,
        error: e.message || 'Could not load. Please try again.' });
    }
  }, [loader]);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

function LoadState({ state, children }) {
  if (state.status === 'loading') return <div className="card" role="status">Loading…</div>;
  if (state.status === 'offline') return (
    <div className="card"><p>You are offline.</p>
      <button onClick={state.reload}>Retry</button></div>);
  if (state.status === 'error') return (
    <div className="card"><p>{state.error}</p>
      <button onClick={state.reload}>Retry</button></div>);
  return children(state.data);
}

const initials = (name) => (name || '?').trim().split(/\s+/)
  .slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

/** Photo when set, initials otherwise. Worker photos need auth to load. */
export function Avatar({ photoUrl, name, size = 56 }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true; let url = null;
    if (photoUrl) {
      fetchPhotoObjectUrl(photoUrl).then((u) => {
        if (live) { url = u; setSrc(u); } else if (u) URL.revokeObjectURL(u);
      }).catch(() => {});
    } else setSrc(null);
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [photoUrl]);
  const style = { width: size, height: size, borderRadius: '50%',
    objectFit: 'cover', display: 'inline-flex', alignItems: 'center',
    justifyContent: 'center', background: '#E6F4EC', color: '#025C30',
    fontWeight: 700, flexShrink: 0 };
  return src
    ? <img src={src} alt={name ? `Photo of ${name}` : 'Profile photo'} style={style} />
    : <span aria-hidden="true" style={style}>{initials(name)}</span>;
}

/** Add / change / remove own profile photo. Optional, never a gate. */
export function PhotoEditor({ kind, photoUrl, name, hint }) {
  const [url, setUrl] = useState(photoUrl ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setUrl(photoUrl ?? null); }, [photoUrl]);
  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) return setError('Photo must be 2 MB or smaller.');
    setBusy(true); setError('');
    try { setUrl((await uploadProfilePhoto(kind, file)).photo_url); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function onRemove() {
    setBusy(true); setError('');
    try { await removeProfilePhoto(kind); setUrl(null); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <div>
      <Avatar photoUrl={url} name={name} size={72} />
      <p>{hint}</p>
      {error && <p role="alert">{error}</p>}
      <label>{url ? 'Change photo' : 'Add photo'} (JPEG, PNG or WebP, up to 2 MB)
        <input type="file" accept="image/jpeg,image/png,image/webp"
          disabled={busy} onChange={onFile} />
      </label>
      {url && (
        <button type="button" disabled={busy} onClick={onRemove}>
          {busy ? 'Working…' : 'Remove photo'}</button>
      )}
    </div>
  );
}

function Chips({ options, value, onChange, max }) {
  const toggle = (v) => {
    if (value.includes(v)) onChange(value.filter((x) => x !== v));
    else if (!max || value.length < max) onChange([...value, v]);
  };
  return (
    <div className="chips">
      {options.map(([v, text]) => (
        <button type="button" key={v} aria-pressed={value.includes(v)}
          onClick={() => toggle(v)}>{text}</button>
      ))}
    </div>
  );
}

const yesNo = (v) => (v === null || v === undefined ? '' : v ? 'yes' : 'no');
const parseYesNo = (v) => (v === '' ? null : v === 'yes');
function YesNo({ text, value, onChange }) {
  return (
    <label>{text} (optional)
      <select value={yesNo(value)} onChange={(e) => onChange(parseYesNo(e.target.value))}>
        <option value="">Prefer not to say</option>
        <option value="yes">Yes</option>
        <option value="no">No</option>
      </select>
    </label>
  );
}

export function QuickStartForm({ onDone }) {
  const existing = useProfile(useCallback(fetchQuickStart, []));
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (existing.status === 'ready' && !form) {
      setForm({
        display_name: existing.data?.display_name ?? '',
        intent: existing.data?.intent ?? 'work',
        adult_confirmed: Boolean(existing.data?.adult_confirmed),
        preferred_language: existing.data?.preferred_language ?? 'telugu',
        area: existing.data?.area ?? '',
      });
    }
  }, [existing, form]);
  if (!form) return <LoadState state={existing}>{() => null}</LoadState>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    if (!form.display_name.trim()) return setError('Add your name.');
    if (!form.area.trim()) return setError('Add your area (not your full address).');
    if (!form.adult_confirmed) return setError('Part-Timers is for people aged 18 and above.');
    setBusy(true); setError('');
    try {
      await saveQuickStart({ ...form, display_name: form.display_name.trim(),
        area: form.area.trim() });
      onDone?.();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form className="card" onSubmit={submit}>
      <h3>Quick start</h3>
      <p>Just the basics. You can add more later, only when you apply or post.</p>
      {error && <p role="alert">{error}</p>}
      <label>Your name<input value={form.display_name} onChange={set('display_name')} /></label>
      <fieldset><legend>I am here to</legend>
        <div className="chips">
          {[['work', 'Find work'], ['hire', 'Hire help'], ['both', 'Both']].map(([v, t]) => (
            <button type="button" key={v} aria-pressed={form.intent === v}
              onClick={() => setForm({ ...form, intent: v })}>{t}</button>
          ))}
        </div>
      </fieldset>
      <label>Preferred language
        <select value={form.preferred_language} onChange={set('preferred_language')}>
          {LANGUAGES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </label>
      <label>Your area (locality only, never your full address)
        <input value={form.area} onChange={set('area')} placeholder="Old Town" /></label>
      <label><input type="checkbox" checked={form.adult_confirmed}
        onChange={(e) => setForm({ ...form, adult_confirmed: e.target.checked })} />
        {' '}I confirm I am 18 or older</label>
      <button className="cta" disabled={busy}>{busy ? 'Saving…' : 'Save and continue'}</button>
    </form>
  );
}

export function AvailabilityGrid({ initial, onSaved }) {
  const [slots, setSlots] = useState(initial ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setSlots(initial ?? []); }, [initial]);
  const has = (weekday, slot) => slots.some((s) => s.weekday === weekday && s.slot === slot);
  const toggle = (weekday, slot) => setSlots(has(weekday, slot)
    ? slots.filter((s) => !(s.weekday === weekday && s.slot === slot))
    : [...slots, { weekday, slot }]);
  async function save() {
    setBusy(true); setError('');
    try {
      const result = await saveAvailability(slots);
      onSaved?.(result);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <div className="card">
      <h3>When are you free?</h3>
      <p>Tap the times you can usually work. Employers see this, not your phone number.</p>
      {error && <p role="alert">{error}</p>}
      <div className="availability" role="grid" aria-label="Weekly availability">
        <span />
        {SLOTS.map(([, t]) => <strong key={t}>{t}</strong>)}
        {DAYS.map((day, weekday) => (
          <Fragment key={day}>
            <strong>{day}</strong>
            {SLOTS.map(([slot, t]) => (
              <button type="button" key={`${day}-${slot}`}
                aria-pressed={has(weekday, slot)}
                aria-label={`${day} ${t}`}
                onClick={() => toggle(weekday, slot)}>
                {has(weekday, slot) ? '✓' : '–'}
              </button>
            ))}
          </Fragment>
        ))}
      </div>
      <button className="cta" disabled={busy} onClick={save}>
        {busy ? 'Saving…' : 'Save availability'}</button>
    </div>
  );
}

const emptyWorker = {
  display_name: '', locality: '', pincode: '', travel_radius_km: 5,
  categories: [], languages: [], skills: '', experience_level: '',
  about: '', education: '', expected_pay: '', has_two_wheeler: null,
  has_smartphone: null, has_driving_licence: null,
};

export function WorkerProfileForm({ gate = false, onDone }) {
  const existing = useProfile(useCallback(fetchWorkerProfile, []));
  const [form, setForm] = useState(null);
  const [availability, setAvailability] = useState([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (existing.status === 'ready' && !form) {
      const p = existing.data;
      setAvailability(p?.availability ?? []);
      setForm(p ? {
        display_name: p.display_name ?? '', locality: p.locality ?? '',
        pincode: p.pincode ?? '', travel_radius_km: p.travel_radius_km ?? 5,
        categories: p.categories ?? [], languages: p.languages ?? [],
        skills: (p.skills ?? []).join(', '),
        experience_level: p.experience_level ?? '', about: p.about ?? '',
        education: p.education ?? '',
        expected_pay: p.expected_daily_pay_paise ? p.expected_daily_pay_paise / 100 : '',
        has_two_wheeler: p.has_two_wheeler, has_smartphone: p.has_smartphone,
        has_driving_licence: p.has_driving_licence,
      } : { ...emptyWorker });
    }
  }, [existing, form]);
  if (!form) return <LoadState state={existing}>{() => null}</LoadState>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const applyReady = form.locality.trim() && /^[1-9][0-9]{5}$/.test(form.pincode)
    && form.categories.length >= 1 && form.languages.length >= 1
    && form.experience_level && availability.length >= 1;
  async function submit(e) {
    e.preventDefault();
    if (gate && !applyReady) {
      return setError('Add your area and pincode, 1–5 work types, a language, '
        + 'your experience level, and at least one free time below.');
    }
    setBusy(true); setError(''); setNotice('');
    try {
      await saveAvailability(availability);
      const saved = await saveWorkerProfile({
        display_name: form.display_name.trim() || undefined,
        locality: form.locality.trim() || null,
        pincode: form.pincode.trim() || null,
        travel_radius_km: Number(form.travel_radius_km) || 5,
        categories: form.categories, languages: form.languages,
        skills: form.skills.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
        experience_level: form.experience_level || null,
        about: form.about.trim() || null,
        education: form.education.trim() || null,
        expected_daily_pay_paise: form.expected_pay
          ? Math.round(Number(form.expected_pay) * 100) : null,
        has_two_wheeler: form.has_two_wheeler,
        has_smartphone: form.has_smartphone,
        has_driving_licence: form.categories.includes('driving')
          ? form.has_driving_licence : null,
      });
      setNotice(saved.apply_ready || applyReady
        ? 'Profile saved. You can apply to jobs now.'
        : 'Profile saved. Add the missing bits before you apply.');
      onDone?.(saved);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <>
      <form className="card" onSubmit={submit}>
        <h3>{gate ? 'Before you apply' : 'Your worker profile'}</h3>
        <p>Employers see your first name, area and work details only.
          Your phone number is shared only after a hire is confirmed.</p>
        <PhotoEditor kind="worker" photoUrl={existing.data?.photo_url}
          name={form.display_name}
          hint="Photo is optional and never needed to apply. Only employers you apply to can see it. Location data is removed from the photo." />
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}
        <label>Your name<input value={form.display_name} onChange={set('display_name')} /></label>
        <h4>Your area</h4>
        <label>Locality<input value={form.locality} onChange={set('locality')}
          placeholder="Old Town" /></label>
        <label>Pincode<input inputMode="numeric" maxLength="6" value={form.pincode}
          onChange={set('pincode')} placeholder="515411" /></label>
        <label>How far can you travel? (km)
          <input type="number" min="1" max="50" value={form.travel_radius_km}
            onChange={set('travel_radius_km')} /></label>
        <fieldset><legend>Work you want (choose 1–5)</legend>
          <Chips options={WORK_CATEGORIES} value={form.categories} max={5}
            onChange={(categories) => setForm({ ...form, categories })} />
        </fieldset>
        <fieldset><legend>Languages you speak</legend>
          <Chips options={LANGUAGES} value={form.languages}
            onChange={(languages) => setForm({ ...form, languages })} />
        </fieldset>
        <label>Experience
          <select value={form.experience_level} onChange={set('experience_level')}>
            <option value="">Choose one</option>
            <option value="new">New to this work</option>
            <option value="some">Some experience</option>
            <option value="experienced">Experienced</option>
          </select>
        </label>
        <label>Skills (optional, separated by commas)
          <input value={form.skills} onChange={set('skills')}
            placeholder="deep cleaning, billing" /></label>
        <label>About you (optional, 160 characters)
          <textarea maxLength="160" value={form.about} onChange={set('about')} /></label>
        <label>Education (optional)<input value={form.education}
          onChange={set('education')} /></label>
        <label>Expected daily pay ₹ (optional)
          <input type="number" min="0" value={form.expected_pay}
            onChange={set('expected_pay')} /></label>
        <YesNo text="Do you have a two-wheeler?" value={form.has_two_wheeler}
          onChange={(v) => setForm({ ...form, has_two_wheeler: v })} />
        <YesNo text="Do you have a smartphone?" value={form.has_smartphone}
          onChange={(v) => setForm({ ...form, has_smartphone: v })} />
        {form.categories.includes('driving') && (
          <YesNo text="Do you have a driving licence?"
            value={form.has_driving_licence}
            onChange={(v) => setForm({ ...form, has_driving_licence: v })} />
        )}
        <button className="cta" disabled={busy}>
          {busy ? 'Saving…' : gate ? 'Save and continue' : 'Save profile'}</button>
      </form>
      <AvailabilityGrid initial={availability}
        onSaved={() => setNotice('Availability saved.')} />
    </>
  );
}

const emptyEmployer = {
  employer_type: '', public_name: '', business_category: '', locality: '',
  contact_person_name: '', about: '', safety_declaration: false,
};

export function EmployerProfileForm({ gate = false, onDone }) {
  const existing = useProfile(useCallback(fetchEmployerProfile, []));
  const [form, setForm] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (existing.status === 'ready' && !form) {
      const p = existing.data;
      setForm(p ? { ...emptyEmployer, ...p,
        employer_type: p.employer_type ?? '', public_name: p.public_name ?? '',
        business_category: p.business_category ?? '', locality: p.locality ?? '',
        contact_person_name: p.contact_person_name ?? '', about: p.about ?? '' }
        : { ...emptyEmployer });
    }
  }, [existing, form]);
  if (!form) return <LoadState state={existing}>{() => null}</LoadState>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    if (gate && !(form.employer_type && form.public_name.trim()
      && form.locality.trim() && form.safety_declaration)) {
      return setError('Add who is hiring, a public name, your locality, '
        + 'and accept the safety declaration.');
    }
    setBusy(true); setError(''); setNotice('');
    try {
      const saved = await saveEmployerProfile({
        employer_type: form.employer_type || null,
        public_name: form.public_name.trim() || null,
        business_category: form.business_category.trim() || null,
        locality: form.locality.trim() || null,
        contact_person_name: form.contact_person_name.trim() || null,
        about: form.about.trim() || null,
        safety_declaration: form.safety_declaration,
      });
      setNotice(saved.post_ready
        ? 'Employer profile saved. You can post jobs now.'
        : 'Saved as a draft. Finish the missing bits before posting.');
      onDone?.(saved);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <form className="card" onSubmit={submit}>
      <h3>{gate ? 'Before you post' : 'Your employer profile'}</h3>
      <p>Workers see your public name and locality. Your phone number is
        shared only after a hire is confirmed.</p>
      <PhotoEditor kind="employer" photoUrl={existing.data?.photo_url}
        name={form.public_name}
        hint="Optional shop or premises photo. Workers can see it on your public profile. Location data is removed from the photo." />
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <label>Who is hiring?
        <select value={form.employer_type} onChange={set('employer_type')}>
          <option value="">Choose one</option>
          <option value="individual">Individual</option>
          <option value="household">Household</option>
          <option value="business">Business</option>
          <option value="event">Event</option>
        </select>
      </label>
      <label>Public name (shop, home or event name workers will see)
        <input value={form.public_name} onChange={set('public_name')} /></label>
      {['business', 'event'].includes(form.employer_type) && (
        <label>Business category<input value={form.business_category}
          onChange={set('business_category')} placeholder="Grocery, cafe, wedding…" /></label>
      )}
      <label>Locality<input value={form.locality} onChange={set('locality')} /></label>
      <label>Contact person<input value={form.contact_person_name}
        onChange={set('contact_person_name')} /></label>
      <label>About (optional)<textarea maxLength="300" value={form.about}
        onChange={set('about')} /></label>
      <label><input type="checkbox" checked={form.safety_declaration}
        onChange={(e) => setForm({ ...form, safety_declaration: e.target.checked })} />
        {' '}I will provide a safe workplace, clear timings and the agreed pay,
        and I will not ask workers for money or original documents.</label>
      <button className="cta" disabled={busy}>
        {busy ? 'Saving…' : gate ? 'Save and continue' : 'Save employer profile'}</button>
    </form>
  );
}

function Sheet({ title, onClose, children }) {
  return (
    <div className="sheet-backdrop" role="presentation" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}
        onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close">✕ Close</button>
        {children}
      </div>
    </div>
  );
}

export const ApplyGateSheet = ({ onClose, onDone }) => (
  <Sheet title="Before you apply" onClose={onClose}>
    <WorkerProfileForm gate onDone={onDone} />
  </Sheet>
);
export const PostGateSheet = ({ onClose, onDone }) => (
  <Sheet title="Before you post" onClose={onClose}>
    <EmployerProfileForm gate onDone={onDone} />
  </Sheet>
);

export function ReportBlock({ userId, applicationId, jobId, name }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('safety');
  const [details, setDetails] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(fn, done) {
    setBusy(true); setNotice('');
    try { await fn(); setNotice(done); }
    catch (e) { setNotice(e.message); } finally { setBusy(false); }
  }
  return (
    <div>
      <button type="button" onClick={() => setOpen(!open)}>
        Report or block{name ? ` ${name}` : ''}</button>
      {notice && <p role="status">{notice}</p>}
      {open && (
        <div className="card">
          <label>Reason
            <select value={reason} onChange={(e) => setReason(e.target.value)}>
              <option value="safety">Safety concern</option>
              <option value="fraud">Fraud or asked for money</option>
              <option value="harassment">Harassment</option>
              <option value="spam">Spam</option>
              <option value="wrong_details">Wrong details</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>Details (optional)<textarea maxLength="500" value={details}
            onChange={(e) => setDetails(e.target.value)} /></label>
          <button type="button" disabled={busy} onClick={() => act(
            () => reportUser({ reported_user_id: userId, application_id: applicationId,
              job_id: jobId, reason, details: details.trim() || undefined }),
            'Report sent. Our team will review it.')}>Send report</button>{' '}
          {userId && (
            <button type="button" disabled={busy} onClick={() => act(
              () => blockUser(userId),
              'Blocked. You will not see each other in hiring flows.')}>
              Block this person</button>
          )}
        </div>
      )}
    </div>
  );
}

const availabilityText = (slots = []) => (slots.length
  ? DAYS.map((day, weekday) => {
    const daySlots = slots.filter((s) => s.weekday === weekday)
      .map((s) => label(SLOTS, s.slot));
    return daySlots.length ? `${day}: ${daySlots.join(', ')}` : null;
  }).filter(Boolean).join(' · ')
  : 'Not shared yet');

export function PublicWorkerProfile({ applicationId }) {
  const state = useProfile(useCallback(
    () => fetchApplicantProfile(applicationId), [applicationId]));
  return (
    <LoadState state={state}>{(p) => p && (
      <article className="card">
        <Avatar photoUrl={p.photo_url} name={p.first_name} />
        <h3>{p.first_name || 'Worker'}{p.locality ? ` · ${p.locality}` : ''}</h3>
        <p>Phone number is shared only after a hire is confirmed.</p>
        {p.about && <p>{p.about}</p>}
        <p>Work: {p.categories.map((c) => label(WORK_CATEGORIES, c)).join(', ') || '—'}</p>
        <p>Languages: {p.languages.map((l) => label(LANGUAGES, l)).join(', ') || '—'}</p>
        <p>Experience: {p.experience_level ?? '—'}
          {p.education ? ` · ${p.education}` : ''}</p>
        {p.skills?.length > 0 && <p>Skills: {p.skills.join(', ')}</p>}
        <p>Can travel up to {p.travel_radius_km} km
          {p.expected_daily_pay_paise
            ? ` · expects about ₹${(p.expected_daily_pay_paise / 100).toLocaleString('en-IN')} / day`
            : ''}</p>
        <p>Free: {availabilityText(p.availability)}</p>
        <p>
          {p.badges?.two_wheeler && <span>Has two-wheeler · </span>}
          {p.badges?.driving_licence && <span>Driving licence · </span>}
          {p.rating_count > 0
            ? `Rated ${p.rating_avg} from ${p.rating_count} jobs` : 'No ratings yet'}
        </p>
        <ReportBlock userId={p.user_id} applicationId={applicationId}
          name={p.first_name} />
      </article>
    )}</LoadState>
  );
}

export function PublicEmployerProfile({ employerId }) {
  const state = useProfile(useCallback(
    () => fetchPublicEmployer(employerId), [employerId]));
  return (
    <LoadState state={state}>{(p) => p && (
      <article className="card">
        <Avatar photoUrl={p.photo_url} name={p.public_name} />
        <h3>{p.public_name}{p.locality ? ` · ${p.locality}` : ''}</h3>
        <p>{label([['individual', 'Individual'], ['household', 'Household'],
          ['business', 'Business'], ['event', 'Event']], p.employer_type)}
          {p.business_category ? ` · ${p.business_category}` : ''}</p>
        {p.about && <p>{p.about}</p>}
        {p.contact_first_name && <p>Contact: {p.contact_first_name}</p>}
        <p>{p.safety_declared
          ? 'Safety declaration accepted: safe workplace, clear timings, agreed pay.'
          : 'Safety declaration not completed yet.'}</p>
        <p>Phone number is shared only after a hire is confirmed.</p>
        <p>{p.rating_count > 0
          ? `Rated ${p.rating_avg} from ${p.rating_count} jobs` : 'No ratings yet'}</p>
        <ReportBlock userId={p.user_id} name={p.public_name} />
      </article>
    )}</LoadState>
  );
}

export function MyProfile({ onOpenPayments } = {}) {
  const blocks = useProfile(useCallback(fetchBlocks, []));
  const [notice, setNotice] = useState('');
  return (
    <>
      <h2>My profile</h2>
      <QuickStartForm />
      <WorkerProfileForm />
      <EmployerProfileForm />
      <div className="card">
        <h3>Blocked people</h3>
        {notice && <p role="status">{notice}</p>}
        <LoadState state={blocks}>{(list) => (list?.length
          ? list.map((b) => (
            <p key={b.user_id}>{b.first_name || 'Blocked person'}{' '}
              <button type="button" onClick={async () => {
                await unblockUser(b.user_id);
                setNotice('Unblocked.');
                blocks.reload();
              }}>Unblock</button></p>
          ))
          : <p>You have not blocked anyone.</p>)}</LoadState>
      </div>
      <div className="card">
        <h3>Payment details</h3>
        <p>Add how you get paid (UPI or bank) and employer billing details.
          Payments are coming soon; details are stored masked only.</p>
        {onOpenPayments && (
          <button type="button" onClick={onOpenPayments}>
            Open payment details
          </button>
        )}
      </div>
      <p>We never ask for government ID numbers, caste, religion, marital
        status or your full home address.</p>
    </>
  );
}
