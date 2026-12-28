import { useState } from 'react';

export const Header = ({ signIn, user, onDashboard, onSignOut }) => (
  <header><a className="logo" href="./"><img src="/logo.svg" alt="Part-Timers logo" width="36" height="36" />Part-Timers</a><nav><a href="#jobs">Jobs</a><a href="#how">How it works</a>
    <button onClick={() => signIn('post')}>Post a job</button>
    {user ? <><button className="cta" onClick={onDashboard}>Dashboard</button>
      <button onClick={onSignOut}>Sign out</button></>
      : <button className="cta" onClick={() => signIn()}>Sign in</button>}</nav></header>);
export const Hero = ({ query, setQuery }) => (
  <section className="hero"><h1>Find part-time work near you</h1><p>Browse open jobs from local employers. No sign-in needed.</p>
    <input type="search" aria-label="Search jobs" placeholder="Search job or place" value={query} onChange={(e) => setQuery(e.target.value)} /></section>);
export const CategoryFilter = ({ list, value, onChange }) => (
  <div className="chips">{list.map((c) => <button key={c} aria-pressed={c === value} onClick={() => onChange(c)}>{c}</button>)}</div>);
export const JobCard = ({ job, onApply }) => (
  <article className="card"><h3>{job.title}</h3>
    <strong>₹{(job.pay_amount_paise / 100).toLocaleString('en-IN')} / {job.pay_period}</strong>
    <p>{job.area}</p><p>{job.category}</p>
    {job.description && <p>{job.description}</p>}
    <button className="cta" onClick={onApply}>Apply</button></article>);
export function JobList({ status, jobs, slow, retry, signIn, clear }) {
  if (status === 'loading') return <>{slow && <p role="status">The server is slow to respond. Still loading…</p>}<div className="grid">{[1, 2, 3].map((i) => <div key={i} className="card skeleton" />)}</div></>;
  if (status !== 'ready') return <div className="card"><p>{status === 'offline' ? 'You are offline.' : 'Jobs could not be loaded.'}</p><button onClick={retry}>Retry</button></div>;
  if (!jobs.length) return <div className="card"><p>No matching jobs.</p><button onClick={clear}>Clear filters</button></div>;
  return <div className="grid">{jobs.map((j) => <JobCard key={j.id} job={j} onApply={() => signIn('apply')} />)}</div>;
}
export const HowItWorks = () => (
  <section id="how"><h2>How it works</h2><div className="grid">{['Browse jobs near you', 'Sign in with your phone', 'Apply and talk to the employer'].map((t, i) => <div className="card" key={t}><b>{i + 1}</b><p>{t}</p></div>)}</div></section>);
export function Earnings() {
  const [pay, setPay] = useState(''), [days, setDays] = useState('');
  return <section className="card"><h2>Estimate your earnings</h2><input type="number" min="0" placeholder="Pay per day (₹)" value={pay} onChange={(e) => setPay(e.target.value)} />
    <input type="number" min="0" max="31" placeholder="Days per month" value={days} onChange={(e) => setDays(e.target.value)} /><p><strong>₹{(pay * days).toLocaleString('en-IN')}</strong> per month, an estimate from your numbers</p></section>;
}
export const Testimonials = () => <section><h2>Testimonials</h2><div className="card">Placeholder: real user feedback will appear here.</div></section>;
export const FAQ = () => (
  <section><h2>FAQ</h2>{[['Do I need an account to browse?', 'No.'], ['How do I apply?', 'Sign in with a one-time code sent to your phone.'], ['How do I post a job?', 'Tap Post a job and sign in.']].map(([q, a]) => <details className="card" key={q}><summary>{q}</summary><p>{a}</p></details>)}</section>);
export const Footer = () => <footer><img src="/logo.svg" alt="" width="28" height="28" /> Part-Timers · local part-time work</footer>;
