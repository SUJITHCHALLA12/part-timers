import { useCallback, useEffect, useState } from 'react';
import { fetchPublicJobs } from './api.js';
import OtpModal from './components/OtpModal.jsx';
import VpnBanner from './components/VpnBanner.jsx';
import { Header, Hero, CategoryFilter, JobList, HowItWorks, Earnings, Testimonials, FAQ, Footer } from './components/sections.jsx';

const pay = (j) => parseFloat(String(j.pay).replace(/,/g, '')) || 0;

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [status, setStatus] = useState('loading');
  const [slow, setSlow] = useState(false);
  const [query, setQuery] = useState('');
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState('default');
  const [otp, setOtp] = useState(false);

  const load = useCallback(async () => {
    if (!navigator.onLine) return setStatus('offline');
    setStatus('loading'); setSlow(false);
    const t = setTimeout(() => setSlow(true), 4000);
    try {
      const d = await fetchPublicJobs();
      setJobs(Array.isArray(d) ? d : d.jobs ?? []); setStatus('ready');
    } catch { setStatus(navigator.onLine ? 'error' : 'offline'); }
    finally { clearTimeout(t); }
  }, []);
  useEffect(() => {
    load();
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
  }, [load]);

  const signIn = (intent) => {
    if (intent) sessionStorage.setItem('pt_intent', intent);
    if (localStorage.getItem('wc_token')) window.location.assign('account.html');
    else setOtp(true);
  };
  const shown = jobs.filter((j) => (cat === 'All' || j.cat === cat) && `${j.title} ${j.place} ${j.cat}`.toLowerCase().includes(query.toLowerCase()));
  if (sort !== 'default') shown.sort((a, b) => (sort === 'high' ? pay(b) - pay(a) : pay(a) - pay(b)));

  return (<>
    <VpnBanner /><Header signIn={signIn} />
    <main>
      <Hero query={query} setQuery={setQuery} />
      <section id="jobs">
        <CategoryFilter list={['All', ...new Set(jobs.map((j) => j.cat).filter(Boolean))]} value={cat} onChange={setCat} />
        <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}><option value="default">Default order</option><option value="high">Pay: high to low</option><option value="low">Pay: low to high</option></select>
        <JobList status={status} jobs={shown} slow={slow} retry={load} signIn={signIn} clear={() => { setQuery(''); setCat('All'); }} />
      </section>
      <HowItWorks /><Earnings /><Testimonials /><FAQ />
    </main>
    <Footer />
    <OtpModal open={otp} onClose={() => setOtp(false)} />
  </>);
}
