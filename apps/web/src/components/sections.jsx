import { useEffect, useState } from 'react';
import { slugify } from '../seo.js';
import { fetchSavedJobs, isSignedIn } from '../api.js';
import { SaveButton } from './Activity.jsx';
import LocationToggle from './LocationToggle.jsx';

export const Header = ({ signIn, user, onDashboard, onSignOut, onEmployers }) => (
  <header><a className="logo" href="./"><img src="/logo-small.svg" alt="Part-Timers logo" width="36" height="36" />Part-Timers</a><nav>{user
    ? <><button onClick={onDashboard}>Home</button><a href="/#how">How it works</a><a href="/safety">Safety</a></>
    : <><a href="/#jobs">Jobs</a><a href="/#how">How it works</a><a href="/#safety">Safety</a></>}
    <button onClick={onEmployers}>Post a job</button>
    {user ? <><button className="cta" onClick={onDashboard}>Dashboard</button>
      <button onClick={onSignOut}>Sign out</button></>
      : <button className="cta" onClick={() => signIn()}>Sign in</button>}</nav></header>);

const JOB_SUGGESTIONS = [
  'Delivery', 'Shop helper', 'Café staff', 'Cleaning', 'Cooking',
  'Tutoring', 'Event help', 'Driving', 'Packing', 'Farm work',
  'Construction', 'Household', 'Office', 'Cashier', 'Waiter',
  'Data entry', 'Sales', 'Security guard', 'Tailoring', 'Electrician',
];

export function Hero({ query, setQuery, area, setArea, areas, categories = [], onSearch, locationOn, onLocationToggle, locating, locateMsg }) {
  const jobSuggestions = [...new Set([
    ...categories.map(({ category }) => category), ...JOB_SUGGESTIONS,
  ])];
  return (
    <section className="hero">
      <h1>Find part-time work near you</h1>
      <p>Browse open jobs from local employers — clear pay, area and timings.</p>
      <form className="searchbar" onSubmit={(e) => { e.preventDefault(); onSearch(); }}>
        <input type="search" aria-label="Job or skill" placeholder="Job or skill — e.g. shop helper"
          list="job-suggestions" autoComplete="off"
          value={query} onChange={(e) => setQuery(e.target.value)} />
        <datalist id="job-suggestions">
          {jobSuggestions.map((suggestion) => (
            <option key={suggestion} value={suggestion} />
          ))}
        </datalist>
        <input type="search" aria-label="Area or PIN code" placeholder="Area or PIN code"
          list="area-suggestions" autoComplete="off"
          value={area} onChange={(e) => setArea(e.target.value)} />
        <datalist id="area-suggestions">
          {areas.map(({ area: a }) => <option key={a} value={a} />)}
        </datalist>
        <button className="cta" type="submit">Search jobs</button>
      </form>
      <div className="hero-actions">
        <LocationToggle on={locationOn} busy={locating} onChange={onLocationToggle}
          hint={locating ? 'Finding your location…' : locateMsg} />
      </div>
      {areas.length > 0 && (
        <div className="chips center" aria-label="Areas with open jobs">
          {areas.slice(0, 8).map(({ area: a, count }) => (
            <button key={a} type="button" onClick={() => { setArea(a); onSearch(a); }}>{a} · {count}</button>
          ))}
        </div>
      )}
    </section>
  );
}

export const ProofBand = ({ meta }) => {
  if (!meta || !meta.open_jobs) return null;
  const items = [
    [meta.open_jobs, meta.open_jobs === 1 ? 'open job' : 'open jobs'],
    meta.employers > 0 && [meta.employers, meta.employers === 1 ? 'employer hiring' : 'employers hiring'],
    meta.areas.length > 0 && [meta.areas.length, meta.areas.length === 1 ? 'area covered' : 'areas covered'],
  ].filter(Boolean);
  return (
    <section className="proof" aria-label="Part-Timers today">
      {items.map(([n, label]) => (
        <div key={label}><strong>{n.toLocaleString('en-IN')}</strong><span>{label}</span></div>
      ))}
    </section>
  );
};

export const CategoryFilter = ({ categories, value, onChange }) => (
  <div className="chips" aria-label="Job categories">
    <button aria-pressed={value === 'All'} onClick={() => onChange('All')}>All jobs</button>
    {categories.map(({ category, count }) => (
      <button key={category} aria-pressed={value === category} onClick={() => onChange(category)}>
        {category} · {count}
      </button>
    ))}
  </div>
);

const fmtDate = (iso) => (iso
  ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : null);
// Distances are snapped/rounded by the API; show them as approximate.
const fmtDistance = (m) => (m == null ? null
  : m < 1000 ? `~${m} m away` : `~${(m / 1000).toFixed(1)} km away`);

export const JobCard = ({ job, onApply, saved, onToggleSaved, onSignIn }) => (
  <article className="card job">
    <div className="job-head"><h3>{job.title}</h3>
      <strong>₹{(job.pay_amount_paise / 100).toLocaleString('en-IN')} / {job.pay_period}</strong></div>
    <p className="job-meta">{[job.area, fmtDistance(job.distance_m), job.category].filter(Boolean).join(' · ')}</p>
    <p className="job-meta">{[
      job.employer_name && `Posted by ${job.employer_name}`,
      fmtDate(job.starts_at) && `Starts ${fmtDate(job.starts_at)}`,
      job.headcount > 1 && `${job.headcount} openings`,
      job.applicant_count > 0 && `${job.applicant_count} applied`,
    ].filter(Boolean).join(' · ')}</p>
    {job.description && <p>{job.description}</p>}
    <div className="job-actions"><button className="cta" onClick={onApply}>Apply</button>{' '}
      <SaveButton jobId={job.id} saved={saved} onToggle={onToggleSaved}
        onSignIn={onSignIn ?? onApply} />{' '}
      <a href={`/job/${job.id}`}>Share job</a></div>
  </article>
);

export function JobList({ status, jobs, slow, retry, signIn, clear, filtered, onEmployers }) {
  const [savedIds, setSavedIds] = useState(() => new Set());
  useEffect(() => {
    if (!isSignedIn()) return;
    fetchSavedJobs()
      .then((list) => setSavedIds(new Set(list.map((j) => j.id))))
      .catch(() => setSavedIds(new Set()));
  }, []);
  if (status === 'loading') return <>{slow && <p role="status">The server is slow to respond. Still loading…</p>}<div className="grid">{[1, 2, 3].map((i) => <div key={i} className="card skeleton" />)}</div></>;
  if (status !== 'ready') return <div className="card"><p>{status === 'offline' ? 'You are offline.' : 'Jobs could not be loaded.'}</p><button onClick={retry}>Retry</button></div>;
  if (!jobs.length && filtered) return (
    <div className="card"><h3>No jobs match that search yet</h3>
      <p>Try a wider area or a different category — new jobs are posted by local employers.</p>
      <button className="cta" onClick={clear}>Show all open jobs</button></div>
  );
  if (!jobs.length) return (
    <div className="card"><h3>No open jobs right now</h3>
      <p>Employers near you have not posted yet. Check back soon — or if you are hiring,
        be the first listing workers here will see.</p>
      <button className="cta" onClick={onEmployers}>Post a job — it is free</button></div>
  );
  return <div className="grid">{jobs.map((j) => (
    <JobCard key={j.id} job={j} onApply={() => signIn('apply')}
      saved={savedIds.has(j.id)} onSignIn={() => signIn('apply')}
      onToggleSaved={(nowSaved) => setSavedIds((prev) => {
        const next = new Set(prev);
        if (nowSaved) next.add(j.id); else next.delete(j.id);
        return next;
      })} />))}</div>;
}

export const HowItWorks = () => (
  <section id="how"><h2>How it works</h2>
    <h3>For workers</h3><div className="grid">
      {[['Browse jobs near you', 'See pay, area and timings before you sign up for anything.'],
        ['Apply in one tap', 'Sign in with a one-time code on WhatsApp — no password to remember.'],
        ['Talk to the employer', 'Your phone number is shared only after the employer hires you. Agree pay before your first shift.']]
        .map(([t, d], i) => <div className="card" key={t}><b>{i + 1}</b><h3>{t}</h3><p>{d}</p></div>)}
    </div>
    <h3>For employers</h3><div className="grid">
      {[['Post a job free', 'Title, honest pay, exact area and shift days — a few minutes, no listing fee right now.'],
        ['Review nearby applicants', 'See who applied from around your area; shortlist, reject or hire.'],
        ['Hire and exchange contact', 'Phone numbers are shared only after you confirm a hire. Pay the worker as agreed.']]
        .map(([t, d], i) => <div className="card" key={t}><b>{i + 1}</b><h3>{t}</h3><p>{d}</p></div>)}
    </div></section>
);

export const EmployerPitch = ({ signIn }) => (
  <section id="employers" className="pitch">
    <h2>Hiring part-time help?</h2>
    <p>Post a job in minutes and reach workers near your shop, café, office or home.
      Posting is free right now, and workers are never charged a fee.</p>
    <div className="grid">
      {[['Post in minutes', 'Title, pay, area and timings. A clear listing — honest pay, exact area, shift days — gets the best applicants.'],
        ['Workers nearby', 'Your job is shown to people searching around your area, with distance shown approximately until you hire.'],
        ['Review and hire', 'See applicants, shortlist or hire. Contact details are exchanged only after you confirm a hire.']]
        .map(([t, d]) => <div className="card" key={t}><h3>{t}</h3><p>{d}</p></div>)}
    </div>
    <button className="cta" onClick={() => signIn('post')}>Post a job — free</button>
  </section>
);

export const Safety = () => (
  <section id="safety"><h2>Staying safe</h2><div className="grid">
    {[['No fees for workers', 'Part-Timers never charges workers to browse or apply. If anyone asks you for money to get a job, do not pay.'],
      ['Your number stays private', 'Employers see your name and area when you apply. Your phone number is shared only after a confirmed hire.'],
      ['Agree pay before you start', 'Check the pay, hours and area on the listing, and confirm them with the employer before your first shift.']]
      .map(([t, d]) => <div className="card" key={t}><h3>{t}</h3><p>{d}</p></div>)}
  </div></section>
);

export function Earnings({ meta }) {
  const typical = meta?.pay ? Math.round(meta.pay.median_day_paise / 100) : null;
  const [pay, setPay] = useState(''), [days, setDays] = useState('12');
  useEffect(() => { if (typical && !pay) setPay(String(typical)); }, [typical]); // eslint-disable-line
  if (!typical) return null; // No real listings yet: no invented pay, no ₹0 estimator.
  return <section className="card"><h2>Estimate your earnings</h2>
    <p>Typical open jobs here pay about ₹{typical.toLocaleString('en-IN')} a day
      (₹{Math.round(meta.pay.min_day_paise / 100).toLocaleString('en-IN')}–₹{Math.round(meta.pay.max_day_paise / 100).toLocaleString('en-IN')}
      across {meta.pay.sample} day/shift listings).</p>
    <input type="number" min="0" aria-label="Pay per day in rupees" placeholder="Pay per day (₹)" value={pay} onChange={(e) => setPay(e.target.value)} />
    <input type="number" min="0" max="31" aria-label="Days per month" placeholder="Days per month" value={days} onChange={(e) => setDays(e.target.value)} />
    <p><strong>₹{(pay * days).toLocaleString('en-IN')}</strong> per month, an estimate from these numbers</p></section>;
}

export const FAQ = () => (
  <section id="faq"><h2>FAQ</h2>{[
    ['Do I need an account to browse?', 'No. Every open job, its pay and its area are visible without signing in.'],
    ['Does Part-Timers charge workers?', 'No. Browsing and applying are free for workers, and posting a job is free for employers right now.'],
    ['How do I apply?', 'Tap Apply and sign in with a one-time code sent to your phone on WhatsApp.'],
    ['How do I post a job?', 'Tap Post a job, sign in with your phone, and add the title, pay, area and timings. It takes a few minutes.'],
    ['When is my phone number shared?', 'Only after an employer confirms a hire, and only with that employer.'],
  ].map(([q, a]) => <details className="card" key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>
);

export const Footer = ({ meta }) => (
  <footer>
    <div className="footer-cols">
      <div><div className="logo"><img src="/logo-small.svg" alt="" width="28" height="28" /> Part-Timers</div>
        <p>Local part-time work in India. No fees charged to workers.</p></div>
      {meta?.areas?.length > 0 && <nav aria-label="Jobs by area"><h3>Jobs by area</h3>
        {meta.areas.slice(0, 8).map(({ area, count }) => (
          <a key={area} href={`/jobs/${slugify(area)}`}>Part-time jobs in {area} · {count}</a>))}</nav>}
      {meta?.area_categories?.length > 0 && <nav aria-label="Jobs by category"><h3>Popular searches</h3>
        {meta.area_categories.slice(0, 8).map(({ area, category, count }) => (
          <a key={`${area}-${category}`} href={`/jobs/${slugify(area)}/${slugify(category)}`}>
            {category} jobs in {area} · {count}</a>))}</nav>}
      <nav aria-label="Company"><h3>Part-Timers</h3>
        <a href="/#jobs">Open jobs</a><a href="/#employers">For employers</a>
        <a href="/#how">How it works</a><a href="/safety">Safety</a>
        <a href="/help">Help &amp; FAQ</a><a href="/terms">Terms</a><a href="/privacy">Privacy</a></nav>
    </div>
  </footer>
);
