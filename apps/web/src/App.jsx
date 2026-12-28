import { useCallback, useEffect, useState } from 'react';
import { fetchJobs, fetchMe, isSignedIn, signOut } from './api.js';
import OtpModal from './components/OtpModal.jsx';
import VpnBanner from './components/VpnBanner.jsx';
import Dashboard from './components/Dashboard.jsx';
import { Header, Hero, CategoryFilter, JobList, HowItWorks, Earnings, Testimonials, FAQ, Footer } from './components/sections.jsx';

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [status, setStatus] = useState('loading');
  const [slow, setSlow] = useState(false);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState('default');
  const [otp, setOtp] = useState(false);
  const [user, setUser] = useState(null);
  const [view, setView] = useState('home');
  const [intent, setIntent] = useState(null);

  const load = useCallback(async () => {
    if (!navigator.onLine) return setStatus('offline');
    setStatus('loading'); setSlow(false);
    const t = setTimeout(() => setSlow(true), 4000);
    try {
      setJobs(await fetchJobs()); setStatus('ready');
    } catch { setStatus(navigator.onLine ? 'error' : 'offline'); }
    finally { clearTimeout(t); }
  }, []);
  useEffect(() => {
    load();
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, [load]);
  useEffect(() => {
    if (isSignedIn()) fetchMe().then(setUser).catch(() => setUser(null));
  }, []);

  const signIn = (next) => {
    setIntent(next ?? null);
    if (user) setView('dashboard');
    else setOtp(true);
  };
  const shown = jobs.filter((j) => (cat === 'All' || j.category === cat)
    && `${j.title} ${j.area} ${j.category}`.toLowerCase().includes(query.toLowerCase()));
  if (sort !== 'default') {
    shown.sort((a, b) => (sort === 'high'
      ? b.pay_amount_paise - a.pay_amount_paise
      : a.pay_amount_paise - b.pay_amount_paise));
  }

  return (<>
    <VpnBanner />
    <Header signIn={signIn} user={user}
      onDashboard={() => setView('dashboard')}
      onSignOut={async () => { await signOut(); setUser(null); setView('home'); }} />
    <main>
      {view === 'dashboard' && user ? (
        <Dashboard user={user} setUser={setUser} initialTab={intent} />
      ) : (<>
        <Hero query={query} setQuery={setQuery} />
        <section id="jobs">
          <CategoryFilter list={['All', ...new Set(jobs.map((j) => j.category).filter(Boolean))]}
            value={cat} onChange={setCat} />
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="default">Default order</option>
            <option value="high">Pay: high to low</option>
            <option value="low">Pay: low to high</option>
          </select>
          <JobList status={status} jobs={shown} slow={slow} retry={load} signIn={signIn}
            clear={() => { setQuery(''); setCat('All'); }} />
        </section>
        <HowItWorks /><Earnings /><Testimonials /><FAQ />
      </>)}
    </main>
    <Footer />
    <OtpModal open={otp} onClose={() => setOtp(false)}
      onSignedIn={(u) => { setUser(u); setOtp(false); setView('dashboard'); }} />
  </>);
}
