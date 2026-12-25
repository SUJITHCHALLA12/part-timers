import { useCallback, useEffect, useMemo, useState } from 'react';
import { fetchPublicJobs } from './api.js';
import OtpModal from './components/OtpModal.jsx';
import { EmptyState, ErrorState, OfflineState, SlowState } from './components/StateScreens.jsx';

const SLOW_MS = 2500;
const isGuest = () => !localStorage.getItem('wc_token');

function JobCard({ job, onApply }) {
  return (
    <article className="card h-100 shadow-sm hover:-translate-y-0.5 transition-transform">
      <div className="card-body flex flex-col gap-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="card-title h5 mb-0">{job.title}</h3>
          <span className="badge text-bg-success">₹{job.payPerHour}/hr</span>
        </div>
        <p className="text-secondary mb-0">{job.employerName || 'Local employer'} · {job.location}</p>
        <div className="flex flex-wrap gap-2 text-sm">
          {job.category && <span className="badge text-bg-light border">{job.category}</span>}
          {job.shift && <span className="badge text-bg-light border">{job.shift}</span>}
          {job.workersNeeded && <span className="badge text-bg-light border">{job.workersNeeded} needed</span>}
        </div>
        {job.description && <p className="card-text line-clamp-3">{job.description}</p>}
        <button type="button" className="btn btn-primary mt-auto" onClick={onApply}>Apply</button>
      </div>
    </article>
  );
}

export default function App() {
  const [guest] = useState(isGuest);
  const [jobs, setJobs] = useState([]);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [otpOpen, setOtpOpen] = useState(false);

  const load = useCallback(async () => {
    if (!navigator.onLine) { setStatus('offline'); return; }
    setStatus('loading');
    const slowTimer = setTimeout(() => setStatus((s) => (s === 'loading' ? 'slow' : s)), SLOW_MS);
    try {
      const data = await fetchPublicJobs();
      setJobs(Array.isArray(data) ? data : data.jobs ?? []);
      setStatus('ready');
    } catch (err) {
      if (!navigator.onLine) setStatus('offline');
      else { setError(err.message); setStatus('error'); }
    } finally { clearTimeout(slowTimer); }
  }, []);

  // Guests see the landing; signed-in users go straight to the app in index.html.
  useEffect(() => {
    if (!guest) return;
    document.body.classList.add('landing-on');
    document.getElementById('app')?.style.setProperty('display', 'none');
    load();
    const goOffline = () => setStatus('offline');
    const goOnline = () => load();
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => { window.removeEventListener('offline', goOffline); window.removeEventListener('online', goOnline); };
  }, [guest, load]);

  const categories = useMemo(() => ['All', ...new Set(jobs.map((j) => j.category).filter(Boolean))], [jobs]);
  const visible = jobs.filter((j) => (category === 'All' || j.category === category) && `${j.title} ${j.location} ${j.category ?? ''}`.toLowerCase().includes(query.toLowerCase()));
  if (!guest) return null;

  const signIn = (intent) => { if (intent) sessionStorage.setItem('pt_intent', intent); setOtpOpen(true); };

  return (
    <div id="landing">
      <header className="navbar navbar-expand bg-white border-bottom sticky-top">
        <div className="container">
          <a className="navbar-brand fw-bold" href="/">⏱ part-timers</a>
          <div className="flex gap-2">
            <button type="button" className="btn btn-outline-primary" onClick={() => signIn('post')}>Post a job</button>
            <button type="button" className="btn btn-primary" onClick={() => signIn()}>Sign in</button>
          </div>
        </div>
      </header>
      <main className="container py-5">
        <section className="text-center mx-auto max-w-2xl">
          <h1 className="display-5 fw-bold">Find part-time work near you</h1>
          <p className="lead text-secondary">Real shifts from local employers. Browse open jobs — no sign-in needed.</p>
          <input className="form-control form-control-lg" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search jobs, places, categories…" aria-label="Search jobs" />
          <div className="flex flex-wrap justify-center gap-2 mt-3">
            {categories.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} className={`btn btn-sm ${c === category ? 'btn-primary' : 'btn-outline-secondary'}`}>{c}</button>
            ))}
          </div>
        </section>
        <section className="mt-5" aria-live="polite">
          {status === 'offline' && <OfflineState onRetry={load} />}
          {status === 'slow' && <SlowState />}
          {status === 'loading' && <p className="text-center text-secondary">Loading jobs…</p>}
          {status === 'error' && <ErrorState message={error} onRetry={load} />}
          {status === 'ready' && (visible.length === 0
            ? <EmptyState onClear={() => { setQuery(''); setCategory('All'); }} />
            : <div className="row g-4">{visible.map((job) => (
                <div className="col-md-6 col-lg-4" key={job.id ?? job._id}>
                  <JobCard job={job} onApply={() => signIn('apply')} />
                </div>))}</div>)}
        </section>
      </main>
      <footer className="border-top py-4 text-center text-secondary">part-timers — local part-time shifts, fairly paid.</footer>
      <OtpModal open={otpOpen} onClose={() => setOtpOpen(false)} />
    </div>
  );
}
