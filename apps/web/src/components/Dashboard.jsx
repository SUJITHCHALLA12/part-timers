import { useCallback, useEffect, useRef, useState } from 'react';
import {
  applyToJob, ensureBothRole, fetchApplicants, fetchApplicationContact, fetchJobs,
  fetchMyApplications, fetchMyJobs, fetchSavedJobs, fetchUnreadCount, postJob,
  respondToOffer, saveJob, setApplicationStatus, unsaveJob, withdrawApplication,
} from '../api.js';
import {
  DeleteAccount, EditJobForm, JobLifecycleButtons, Notifications,
  OutcomeRating,
} from './Activity.jsx';
import { fetchEmployerProfile, fetchWorkerProfile } from '../api.js';
import {
  ApplyGateSheet, Avatar, MyProfile, PostGateSheet, PublicWorkerProfile,
} from './Profiles.jsx';
import PaymentDetails from './Payments.jsx';
import { Earnings, MessageButton, Messages } from './MessagesEarnings.jsx';
import Security from './Security.jsx';
import LocationToggle from './LocationToggle.jsx';
import { WorkKinds } from './LandingSections.jsx';

export const payLabel = (paise, period) =>
  `₹${(paise / 100).toLocaleString('en-IN')} / ${period}`;
const whenLabel = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', {
  day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
}) : null);

export const statusLabel = (status) => ({
  applied: 'Applied', shortlisted: 'Shortlisted', offered: 'Offer received',
  hired: 'Hired', completed: 'Work completed', no_show: 'No-show',
  rejected: 'Rejected', withdrawn: 'Withdrawn', declined: 'Offer declined',
}[status] ?? status);

/**
 * Call / WhatsApp buttons for a hired application. The number is fetched
 * from the contact endpoint on click, never embedded in list responses;
 * the API only returns it after the worker has accepted the offer.
 */
function ContactButtons({ applicationId, label }) {
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function reveal() {
    setBusy(true); setError('');
    try { setPhone((await fetchApplicationContact(applicationId)).contact_phone); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (!phone) return (<>
    <button disabled={busy} onClick={reveal}>
      {busy ? 'Loading…' : label}
    </button>
    {error && <span role="alert"> {error}</span>}
  </>);
  const digits = phone.replace(/[^0-9]/g, '');
  return (<span>
    <a href={`tel:${phone}`}>Call {phone}</a>{' · '}
    <a href={`https://wa.me/${digits}`} target="_blank" rel="noreferrer">WhatsApp</a>
  </span>);
}

function useLoad(loader, deps = []) {
  const [state, setState] = useState({ status: 'loading', data: null, error: '' });
  const seq = useRef(0);
  const load = useCallback(async () => {
    const mine = ++seq.current;
    if (!navigator.onLine) return setState({ status: 'offline', data: null, error: '' });
    setState((s) => ({ ...s, status: 'loading', error: '' }));
    try {
      const data = await loader();
      if (mine !== seq.current) return; // a newer load already won
      setState({ status: 'ready', data, error: '' });
    } catch (e) {
      if (mine !== seq.current) return;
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

function State({ state, empty, children }) {
  if (state.status === 'loading') return <div className="card" role="status">Loading…</div>;
  if (state.status === 'offline') return (
    <div className="card"><p>You are offline.</p><button onClick={state.reload}>Retry</button></div>);
  if (state.status === 'error') return (
    <div className="card"><p>{state.error}</p><button onClick={state.reload}>Retry</button></div>);
  if (!state.data?.length) return <div className="card"><p>{empty}</p></div>;
  return children(state.data);
}

function WorkerDashboard({ user, setUser, onNavigate, onMessage }) {
  const [kind, setKind] = useState('');
  const [coords, setCoords] = useState(null);
  const [locBusy, setLocBusy] = useState(false);
  const [locMsg, setLocMsg] = useState('');
  const jobs = useLoad(
    () => fetchJobs({ q: kind || undefined, lat: coords?.lat, lng: coords?.lng }),
    [kind, coords],
  );
  const apps = useLoad(fetchMyApplications);
  const saved = useLoad(fetchSavedJobs);
  const profile = useLoad(fetchWorkerProfile);
  const firstName = (profile.data?.display_name || '').trim().split(/\s+/)[0];
  const toggleLocation = (on) => {
    if (!on) { setCoords(null); setLocMsg(''); return; }
    if (!navigator.geolocation) {
      setLocMsg('Location is not available on this device — showing all areas.');
      return;
    }
    setLocBusy(true); setLocMsg('');
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        // Coarse only (~110 m): exact position never leaves the device.
        setCoords({ lat: Number(c.latitude.toFixed(3)), lng: Number(c.longitude.toFixed(3)) });
        setLocBusy(false);
        setLocMsg('Showing jobs within 25 km of you.');
      },
      () => { setLocBusy(false); setLocMsg('Location permission denied — showing all areas.'); },
      { timeout: 10000 },
    );
  };
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const appliedIds = new Set((apps.data ?? []).filter((a) => !['withdrawn', 'declined', 'rejected'].includes(a.status))
    .map((a) => a.job_id));
  const savedIds = new Set((saved.data ?? []).map((j) => j.id));

  async function toggleSave(job) {
    const key = `save-${job.id}`;
    setBusy(key); setNotice('');
    try {
      if (savedIds.has(job.id)) { await unsaveJob(job.id); setNotice('Removed from saved jobs.'); }
      else { await saveJob(job.id); setNotice('Saved. Find it in the Saved tab.'); }
      saved.reload();
    } catch (e) { setNotice(e.message); }
    finally { setBusy(''); }
  }
  const [gateJob, setGateJob] = useState(null);

  async function apply(job) {
    try {
      const profile = await fetchWorkerProfile();
      if (!profile?.apply_ready) { setGateJob(job); return; }
    } catch { setGateJob(job); return; }
    await act(job.id, async () => {
      setUser(await ensureBothRole(user));
      await applyToJob(job.id);
    }, 'Applied. The employer can now review your application.');
  }

  async function act(key, fn, done) {
    setBusy(key); setNotice('');
    try { await fn(); setNotice(done); apps.reload(); }
    catch (e) { setNotice(e.message); }
    finally { setBusy(''); }
  }

  const activeApps = (apps.data ?? []).filter(
    (a) => !['withdrawn', 'declined', 'rejected'].includes(a.status)).length;
  return (<>
    <h2>{firstName ? `Namaste, ${firstName}` : 'Welcome back'}</h2>
    <p>Your part-time work feed — jobs near you, your applications and saved jobs in one place.</p>
    <div className="grid" aria-label="Shortcuts">
      <button className="card" onClick={() => document.getElementById('my-applications')
        ?.scrollIntoView({ behavior: 'smooth' })}>
        <strong>{activeApps}</strong><br />My applications</button>
      <button className="card" onClick={() => onNavigate('saved')}>
        <strong>{saved.data?.length ?? 0}</strong><br />Saved jobs</button>
      <button className="card" onClick={() => onNavigate('profile')}>
        <strong>Profile</strong><br />{profile.data?.apply_ready ? 'Ready to apply' : 'Complete your profile'}</button>
      <button className="card" onClick={() => onNavigate('employer')}>
        <strong>Post a job</strong><br />Hire part-time help</button>
    </div>
    <WorkKinds selected={kind} onPick={(term) => setKind(term === kind ? '' : term)} />
    <LocationToggle on={Boolean(coords)} busy={locBusy} onChange={toggleLocation}
      label="Location" hint={locBusy ? 'Finding your location…' : locMsg} />
    <h2 id="jobs">{coords ? 'Jobs near you' : 'Jobs for you'}</h2>
    {notice && <div className="card" role="status">{notice}</div>}
    <State state={jobs} empty="No open jobs right now. Check back soon.">
      {(list) => <div className="grid">{list.map((j) => (
        <article className="card" key={j.id}>
          <h3>{j.title}</h3>
          <strong>{payLabel(j.pay_amount_paise, j.pay_period)}</strong>
          <p>{j.area} · {j.category}{whenLabel(j.starts_at) ? ` · ${whenLabel(j.starts_at)}` : ''}</p>
          {j.description && <p>{j.description}</p>}
          <button className="cta" disabled={busy === j.id || appliedIds.has(j.id)}
            onClick={() => apply(j)}>
            {appliedIds.has(j.id) ? 'Applied' : busy === j.id ? 'Applying…' : 'Apply'}
          </button>{' '}
          <button aria-pressed={savedIds.has(j.id)} disabled={busy === `save-${j.id}`}
            onClick={() => toggleSave(j)}>
            {busy === `save-${j.id}` ? 'Saving…' : savedIds.has(j.id) ? 'Saved' : 'Save'}
          </button>
        </article>))}
      </div>}
    </State>

    {gateJob && (
      <ApplyGateSheet onClose={() => setGateJob(null)}
        onDone={async (saved) => {
          if (!saved?.apply_ready) return;
          const job = gateJob;
          setGateJob(null);
          await act(job.id, async () => {
            setUser(await ensureBothRole(user));
            await applyToJob(job.id);
          }, 'Applied. The employer can now review your application.');
        }} />
    )}
    <h2 id="my-applications">My applications</h2>
    <State state={apps} empty="You have not applied to any job yet.">
      {(list) => list.map((a) => (
        <article className="card" key={a.id}>
          <h3>{a.title}</h3>
          <p>{payLabel(a.pay_amount_paise, a.pay_period)} · {a.area} · {a.category}</p>
          <p>Status: <strong>{statusLabel(a.status)}</strong></p>
          {a.status === 'offered' && (<>
            <p>The employer has offered you this job. Accepting shares
              contact details with both of you.</p>
            <button className="cta" disabled={busy === a.id}
              onClick={() => act(a.id, () => respondToOffer(a.id, true),
                'Offer accepted. You can now contact the employer.')}>
              {busy === a.id ? 'Accepting…' : 'Accept offer'}
            </button>{' '}
            <button disabled={busy === a.id}
              onClick={() => act(a.id, () => respondToOffer(a.id, false), 'Offer declined.')}>
              Decline
            </button>
          </>)}
          {['hired', 'completed'].includes(a.status) && (<>
            <ContactButtons applicationId={a.id} label="Show employer contact" />{' '}
            <MessageButton applicationId={a.id} onOpen={onMessage} />
          </>)}
          {['hired', 'completed', 'no_show'].includes(a.status) && (
            <OutcomeRating applicationId={a.id} status={a.status}
              userId={user.id} isEmployer={false}
              onChanged={() => apps.reload()} />)}
          {['applied', 'shortlisted'].includes(a.status) && (
            <button disabled={busy === a.id}
              onClick={() => act(a.id, () => withdrawApplication(a.id), 'Application withdrawn.')}>
              {busy === a.id ? 'Withdrawing…' : 'Withdraw'}
            </button>)}
        </article>))}
    </State>
  </>);
}

const CATEGORIES = ['Delivery', 'Cleaning', 'Cooking / Kitchen', 'Shop helper', 'Tutoring',
  'Farm work', 'Construction helper', 'Event help', 'Driving', 'Other'];

function PostJobForm({ user, setUser, onPosted }) {
  const [form, setForm] = useState({
    title: '', category: CATEGORIES[0], description: '', pay: '', pay_period: 'day',
    area: '', lat: '', lng: '', headcount: '1',
    shift_start_time: '', shift_end_time: '', pay_timing: 'daily',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [gate, setGate] = useState(false);
  const [locOn, setLocOn] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [locMsg, setLocMsg] = useState('');
  const toggleLocation = (on) => {
    if (!on) { setLocOn(false); setLocMsg(''); setForm({ ...form, lat: '', lng: '' }); return; }
    if (!navigator.geolocation) { setLocMsg('Location is not available on this device — type coordinates instead.'); return; }
    setLocBusy(true); setLocMsg('');
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        // Coarse only (~110 m): exact position never leaves the device.
        setForm((f) => ({ ...f, lat: c.latitude.toFixed(3), lng: c.longitude.toFixed(3) }));
        setLocOn(true); setLocBusy(false);
        setLocMsg('Job location set from this device (approximate). Workers see area + distance only.');
      },
      () => { setLocBusy(false); setLocMsg('Location permission denied — type coordinates instead.'); },
      { timeout: 10000 },
    );
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    const lat = Number(form.lat); const lng = Number(form.lng);
    const pay = Math.round(Number(form.pay) * 100);
    if (form.title.trim().length < 3) return setError('Give the job a title (at least 3 characters).');
    if (!form.area.trim()) return setError('Enter the area where the work is.');
    if (!(pay > 0)) return setError('Enter the pay amount in rupees.');
    if (!form.shift_start_time || !form.shift_end_time) return setError('Add the shift start and end time.');
    if (form.shift_start_time === form.shift_end_time) return setError('Shift end must differ from shift start. An end earlier than the start means the shift ends the next day.');
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)
      || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return setError('Enter valid job coordinates. In Google Maps, long-press the place to copy latitude and longitude. Workers only see approximate distance.');
    }
    try {
      const profile = await fetchEmployerProfile();
      if (!profile?.post_ready) { setGate(true); return; }
    } catch { setGate(true); return; }
    await doPost(pay, lat, lng);
  }

  async function doPost(pay, lat, lng) {
    setBusy(true); setError('');
    try {
      setUser(await ensureBothRole(user));
      await postJob({
        title: form.title.trim(), category: form.category,
        description: form.description.trim(), pay_amount_paise: pay,
        pay_period: form.pay_period, area: form.area.trim(), lat, lng,
        headcount: Math.max(1, Math.min(100, Number(form.headcount) || 1)),
        shift_start_time: form.shift_start_time, shift_end_time: form.shift_end_time,
        pay_timing: form.pay_timing,
      });
      setForm({ ...form, title: '', description: '', pay: '' });
      onPosted();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }

  return (<>
    <form className="card" onSubmit={submit}>
      <h3>Post a job</h3>
      {error && <p role="alert">{error}</p>}
      <label>Title<input value={form.title} onChange={set('title')} placeholder="Evening shop helper" /></label>
      <label>Category<select value={form.category} onChange={set('category')}>
        {CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Description<textarea value={form.description} onChange={set('description')}
        placeholder="What the work is, timings, anything to bring" /></label>
      <label>Pay (₹)<input type="number" min="1" value={form.pay} onChange={set('pay')} /></label>
      <label>Per<select value={form.pay_period} onChange={set('pay_period')}>
        {['hour', 'day', 'shift', 'month'].map((p) => <option key={p}>{p}</option>)}</select></label>
      <label>Shift starts<input type="time" required value={form.shift_start_time} onChange={set('shift_start_time')} /></label>
      <label>Shift ends<input type="time" required value={form.shift_end_time} onChange={set('shift_end_time')} /></label>
      <label>Pay timing<select value={form.pay_timing} onChange={set('pay_timing')}>
        <option value="end_of_shift">At end of shift</option>
        <option value="daily">Daily</option>
        <option value="weekly">Weekly</option>
        <option value="monthly">Monthly</option>
        <option value="on_completion">On completion</option></select></label>
      <label>Area<input value={form.area} onChange={set('area')} placeholder="Tadipatri" /></label>
      <LocationToggle on={locOn} busy={locBusy} onChange={toggleLocation}
        label="Use this device's location for the job" hint={locMsg} />
      <label>Latitude<input inputMode="decimal" value={form.lat} onChange={set('lat')} placeholder="14.91" /></label>
      <label>Longitude<input inputMode="decimal" value={form.lng} onChange={set('lng')} placeholder="78.01" /></label>
      <label>Workers needed<input type="number" min="1" max="100" value={form.headcount} onChange={set('headcount')} /></label>
      <button className="cta" disabled={busy}>{busy ? 'Posting…' : 'Post job'}</button>
    </form>
    {gate && (
        <PostGateSheet onClose={() => setGate(false)}
          onDone={async (saved) => {
            if (!saved?.post_ready) return;
            setGate(false);
            await doPost(Math.round(Number(form.pay) * 100),
              Number(form.lat), Number(form.lng));
          }} />
    )}
  </>);
}

function Applicants({ job, userId, onMessage }) {
  const apps = useLoad(() => fetchApplicants(job.id), [job.id]);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [profileId, setProfileId] = useState(null);
  async function act(id, status) {
    setBusy(id); setError('');
    try { await setApplicationStatus(id, status); apps.reload(); }
    catch (e) { setError(e.message); }
    finally { setBusy(''); }
  }
  return (<div>
    {error && <p role="alert">{error}</p>}
    <State state={apps} empty="No applicants yet.">
      {(list) => list.map((a) => (
        <div className="applicant" key={a.id}>
          <button onClick={() => setProfileId(profileId === a.id ? null : a.id)}>
            {profileId === a.id ? 'Hide profile' : 'View profile'}
          </button>
          {profileId === a.id && <PublicWorkerProfile applicationId={a.id} />}
          <Avatar photoUrl={a.worker_photo_url} name={a.worker_name} size={40} />
          <span>{a.worker_name || 'Worker'}{a.worker_area ? ` · ${a.worker_area}` : ''}
            {' '}· <strong>{a.status === 'offered' ? 'Offer sent' : statusLabel(a.status)}</strong></span>
          {a.status === 'applied' && <>
            <button disabled={busy === a.id} onClick={() => act(a.id, 'shortlisted')}>Shortlist</button>
            <button disabled={busy === a.id} onClick={() => act(a.id, 'rejected')}>Reject</button>
          </>}
          {a.status === 'shortlisted' && <>
            <button disabled={busy === a.id} onClick={() => act(a.id, 'offered')}>Send offer</button>
            <button disabled={busy === a.id} onClick={() => act(a.id, 'rejected')}>Reject</button>
          </>}
          {a.status === 'offered' && <>
            <span>Waiting for the worker to accept. Contact details are
              shared only after they accept.</span>
            <button disabled={busy === a.id} onClick={() => act(a.id, 'rejected')}>Withdraw offer</button>
          </>}
          {['hired', 'completed'].includes(a.status) && (<>
            <ContactButtons applicationId={a.id} label="Show worker contact" />{' '}
            <MessageButton applicationId={a.id} onOpen={onMessage} />
          </>)}
          {['hired', 'completed', 'no_show'].includes(a.status) && (
            <OutcomeRating applicationId={a.id} status={a.status}
              userId={userId} isEmployer onChanged={() => apps.reload()} />)}
        </div>))}
    </State>
  </div>);
}

function SavedDashboard({ user, setUser, onNavigate }) {
  const saved = useLoad(fetchSavedJobs);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  async function apply(job) {
    setBusy(job.id); setNotice('');
    try {
      const profile = await fetchWorkerProfile();
      if (!profile?.apply_ready) {
        setNotice('Complete your worker profile before applying.');
        onNavigate?.('profile');
        return;
      }
      setUser(await ensureBothRole(user));
      await applyToJob(job.id);
      setNotice('Applied. The employer can now review your application.');
    } catch (e) { setNotice(e.message); }
    finally { setBusy(''); }
  }
  async function remove(jobId) {
    setBusy(jobId); setNotice('');
    try { await unsaveJob(jobId); saved.reload(); }
    catch (e) { setNotice(e.message); }
    finally { setBusy(''); }
  }
  return (<>
    <h2>Saved jobs</h2>
    {notice && <div className="card" role="alert">{notice}</div>}
    <State state={saved} empty="No saved jobs yet. Save a job from the feed to find it here.">
      {(list) => <div className="grid">{list.map((j) => (
        <article className="card" key={j.id}>
          <h3>{j.title}</h3>
          <strong>{payLabel(j.pay_amount_paise, j.pay_period)}</strong>
          <p>{j.area} · {j.category}</p>
          {j.description && <p>{j.description}</p>}
          {j.status && j.status !== 'open'
            ? <p>This job is {j.status} and is no longer taking applications.</p>
            : (<><button className="cta" disabled={busy === j.id} onClick={() => apply(j)}>
                {busy === j.id ? 'Applying…' : 'Apply'}</button>{' '}</>)}
          <button disabled={busy === j.id} onClick={() => remove(j.id)}>
            {busy === j.id ? 'Removing…' : 'Remove from saved'}</button>
        </article>))}
      </div>}
    </State>
  </>);
}

function EmployerDashboard({ user, setUser, onMessage }) {
  const mine = useLoad(fetchMyJobs);
  const [openId, setOpenId] = useState(null);
  const [editId, setEditId] = useState(null);
  const [posted, setPosted] = useState(false);
  const [notice, setNotice] = useState('');
  return (<>
    <h2>Hire workers</h2>
    {posted && <div className="card" role="status">Job posted. It is now in the public feed.</div>}
    {notice && <div className="card" role="status">{notice}</div>}
    <PostJobForm user={user} setUser={setUser}
      onPosted={() => { setPosted(true); mine.reload(); }} />
    <h2>My posted jobs</h2>
    <State state={mine} empty="You have not posted a job yet.">
      {(list) => list.map((j) => (
        <article className="card" key={j.id}>
          <h3>{j.title}</h3>
          <p>{payLabel(j.pay_amount_paise, j.pay_period)} · {j.area} · {j.category}
            {' '}· {j.status} · {j.applicant_count} applicant{j.applicant_count === 1 ? '' : 's'}</p>
          <button onClick={() => setOpenId(openId === j.id ? null : j.id)}>
            {openId === j.id ? 'Hide applicants' : 'Review applicants'}
          </button>{' '}
          {j.status === 'open' && (<>
            <button onClick={() => setEditId(editId === j.id ? null : j.id)}>
              {editId === j.id ? 'Hide edit form' : 'Edit job'}
            </button>{' '}
          </>)}
          <JobLifecycleButtons job={j} onChanged={() => {
            setNotice(j.status === 'open'
              ? 'Job closed. You can repost it from your posted jobs.'
              : 'Job reposted as a new open listing.');
            mine.reload();
          }} />
          {editId === j.id && j.status === 'open' && (
            <EditJobForm job={j} onCancel={() => setEditId(null)}
              onDone={() => {
                setEditId(null); setNotice('Job updated.'); mine.reload();
              }} />)}
          {openId === j.id && <Applicants job={j} userId={user.id} onMessage={onMessage} />}
        </article>))}
    </State>
  </>);
}

export default function Dashboard({ user, setUser, initialTab }) {
  const [tab, setTab] = useState(
    initialTab === 'post' ? 'employer'
      : ['worker', 'saved', 'employer', 'notifications', 'profile',
          'messages', 'earnings', 'payments'].includes(initialTab)
        ? initialTab : 'worker');
  const [openConversation, setOpenConversation] = useState(null);
  const showConversation = (conversation) => {
    setOpenConversation(conversation); setTab('messages');
  };
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    fetchUnreadCount().then(setUnread).catch(() => setUnread(0));
  }, []);
  return (
    <section aria-label="Dashboard">
      <div className="chips" role="tablist" aria-label="Dashboard">
        <button role="tab" aria-selected={tab === 'worker'} aria-pressed={tab === 'worker'}
          onClick={() => setTab('worker')}>Home</button>
        <button role="tab" aria-selected={tab === 'saved'} aria-pressed={tab === 'saved'}
          onClick={() => setTab('saved')}>Saved</button>
        <button role="tab" aria-selected={tab === 'employer'} aria-pressed={tab === 'employer'}
          onClick={() => setTab('employer')}>Hire workers</button>
        <button role="tab" aria-selected={tab === 'notifications'}
          aria-pressed={tab === 'notifications'}
          onClick={() => setTab('notifications')}>
          Notifications{unread > 0 ? ` (${unread} unread)` : ''}
        </button>
        <button role="tab" aria-selected={tab === 'profile'} aria-pressed={tab === 'profile'}
          onClick={() => setTab('profile')}>My profile</button>
        <button role="tab" aria-selected={tab === 'messages'}
          aria-pressed={tab === 'messages'}
          onClick={() => { setOpenConversation(null); setTab('messages'); }}>Messages</button>
        <button role="tab" aria-selected={tab === 'earnings'}
          aria-pressed={tab === 'earnings'}
          onClick={() => setTab('earnings')}>Earnings</button>
        <button role="tab" aria-selected={tab === 'payments'} aria-pressed={tab === 'payments'}
          onClick={() => setTab('payments')}>Payment details</button>
        <button role="tab" aria-selected={tab === 'security'} aria-pressed={tab === 'security'}
          onClick={() => setTab('security')}>Sign-in security</button>
      </div>
      {tab === 'worker'
        ? <WorkerDashboard user={user} setUser={setUser} onNavigate={setTab}
            onMessage={showConversation} />
        : tab === 'saved'
          ? <SavedDashboard user={user} setUser={setUser} onNavigate={setTab} />
          : tab === 'employer'
          ? <EmployerDashboard user={user} setUser={setUser}
              onMessage={showConversation} />
          : tab === 'notifications'
            ? <Notifications onUnreadChange={setUnread} />
            : tab === 'messages'
              ? <Messages initialConversation={openConversation} />
              : tab === 'earnings'
                ? <Earnings />
                : tab === 'payments'
                  ? <PaymentDetails />
                  : tab === 'security'
                    ? <Security />
              : (<>
                  <MyProfile onOpenPayments={() => setTab('payments')} />
                  <DeleteAccount onDeleted={() => setUser(null)} />
                </>)}
      <div className="card">
        <p>Payments are coming soon — you can save payment details now.
          Earnings shown are expected amounts, not payouts. Push
          notifications are opt-in from the Notifications tab.</p>
      </div>
    </section>
  );
}
