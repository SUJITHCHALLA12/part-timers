import { useCallback, useEffect, useState } from 'react';
import {
  applyToJob, ensureBothRole, fetchApplicants, fetchApplicationContact, fetchJobs,
  fetchMyApplications, fetchMyJobs, fetchSavedJobs, fetchUnreadCount, postJob,
  respondToOffer, setApplicationStatus, withdrawApplication,
} from '../api.js';
import {
  DeleteAccount, EditJobForm, JobLifecycleButtons, Notifications,
  OutcomeRating, SaveButton,
} from './Activity.jsx';
import { fetchEmployerProfile, fetchWorkerProfile } from '../api.js';
import {
  ApplyGateSheet, Avatar, MyProfile, PostGateSheet, PublicWorkerProfile,
} from './Profiles.jsx';
import PaymentDetails from './Payments.jsx';
import LocationToggle from './LocationToggle.jsx';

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

function State({ state, empty, children }) {
  if (state.status === 'loading') return <div className="card" role="status">Loading…</div>;
  if (state.status === 'offline') return (
    <div className="card"><p>You are offline.</p><button onClick={state.reload}>Retry</button></div>);
  if (state.status === 'error') return (
    <div className="card"><p>{state.error}</p><button onClick={state.reload}>Retry</button></div>);
  if (!state.data?.length) return <div className="card"><p>{empty}</p></div>;
  return children(state.data);
}

function WorkerDashboard({ user, setUser }) {
  const jobs = useLoad(() => fetchJobs());
  const apps = useLoad(fetchMyApplications);
  const saved = useLoad(fetchSavedJobs);
  const savedIds = new Set((saved.data ?? []).map((j) => j.id));
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const appliedIds = new Set((apps.data ?? []).filter((a) => !['withdrawn', 'declined', 'rejected'].includes(a.status))
    .map((a) => a.job_id));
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

  return (<>
    <h2>Find work</h2>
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
          <SaveButton jobId={j.id} saved={savedIds.has(j.id)}
            onToggle={() => saved.reload()} />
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
    <h2>Saved jobs</h2>
    <State state={saved} empty="No saved jobs yet. Tap Save job on a listing to keep it here.">
      {(list) => list.map((j) => (
        <article className="card" key={j.id}>
          <h3>{j.title}</h3>
          <p>{payLabel(j.pay_amount_paise, j.pay_period)} · {j.area} · {j.category}
            {j.employer_name ? ` · Posted by ${j.employer_name}` : ''}</p>
          {j.status !== 'open'
            ? <p>This job is {j.status} and is no longer taking applications.</p>
            : (
              <button className="cta" disabled={busy === j.id || appliedIds.has(j.id)}
                onClick={() => apply(j)}>
                {appliedIds.has(j.id) ? 'Applied' : busy === j.id ? 'Applying…' : 'Apply'}
              </button>
            )}{' '}
          <SaveButton jobId={j.id} saved onToggle={() => saved.reload()} />
        </article>))}
    </State>
    <h2>My applications</h2>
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
          {['hired', 'completed'].includes(a.status) && (
            <ContactButtons applicationId={a.id} label="Show employer contact" />)}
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

function Applicants({ job, userId }) {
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
          {['hired', 'completed'].includes(a.status) && (
            <ContactButtons applicationId={a.id} label="Show worker contact" />)}
          {['hired', 'completed', 'no_show'].includes(a.status) && (
            <OutcomeRating applicationId={a.id} status={a.status}
              userId={userId} isEmployer onChanged={() => apps.reload()} />)}
        </div>))}
    </State>
  </div>);
}

function EmployerDashboard({ user, setUser }) {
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
          {openId === j.id && <Applicants job={j} userId={user.id} />}
        </article>))}
    </State>
  </>);
}

export default function Dashboard({ user, setUser, initialTab }) {
  const [tab, setTab] = useState(initialTab === 'post' ? 'employer' : 'worker');
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    fetchUnreadCount().then(setUnread).catch(() => setUnread(0));
  }, []);
  return (
    <section aria-label="Dashboard">
      <div className="chips" role="tablist" aria-label="Dashboard">
        <button role="tab" aria-selected={tab === 'worker'} aria-pressed={tab === 'worker'}
          onClick={() => setTab('worker')}>Find work</button>
        <button role="tab" aria-selected={tab === 'employer'} aria-pressed={tab === 'employer'}
          onClick={() => setTab('employer')}>Hire workers</button>
        <button role="tab" aria-selected={tab === 'notifications'}
          aria-pressed={tab === 'notifications'}
          onClick={() => setTab('notifications')}>
          Notifications{unread > 0 ? ` (${unread} unread)` : ''}
        </button>
        <button role="tab" aria-selected={tab === 'profile'} aria-pressed={tab === 'profile'}
          onClick={() => setTab('profile')}>My profile</button>
        <button role="tab" aria-selected={tab === 'payments'} aria-pressed={tab === 'payments'}
          onClick={() => setTab('payments')}>Payment details</button>
      </div>
      {tab === 'worker'
        ? <WorkerDashboard user={user} setUser={setUser} />
        : tab === 'employer'
          ? <EmployerDashboard user={user} setUser={setUser} />
          : tab === 'notifications'
            ? <Notifications onUnreadChange={setUnread} />
            : tab === 'payments'
              ? <PaymentDetails />
              : (<>
                  <MyProfile onOpenPayments={() => setTab('payments')} />
                  <DeleteAccount onDeleted={() => setUser(null)} />
                </>)}
      <div className="card">
        <p>Messages and earnings are not available yet. Payments are coming soon — you can save payment details now. Notifications here are in-app only; no push notifications yet.</p>
      </div>
    </section>
  );
}
