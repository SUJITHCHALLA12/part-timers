import { useCallback, useEffect, useState } from 'react';
import { fetchJobs, fetchJobsMeta, fetchMe, isSignedIn, signOut } from './api.js';
import OtpModal from './components/OtpModal.jsx';
import VpnBanner from './components/VpnBanner.jsx';
import Dashboard from './components/Dashboard.jsx';
import { Header, Hero, ProofBand, CategoryFilter, JobList, HowItWorks, EmployerPitch, Safety, Earnings, FAQ, Footer } from './components/sections.jsx';
import { AreaPage, JobPage, StaticPage } from './components/pages.jsx';
import { PublicEmployerProfile } from './components/Profiles.jsx';
import { setSeo } from './seo.js';

const route = (() => {
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (parts[0] === 'jobs' && parts[1]) return { name: 'area', area: parts[1], category: parts[2] };
  if (parts[0] === 'job' && parts[1]) return { name: 'job', id: parts[1] };
  if (parts[0] === 'employer' && parts[1]) return { name: 'employer', id: parts[1] };
  if (['safety', 'terms', 'privacy', 'help'].includes(parts[0])) return { name: 'static', page: parts[0] };
  return { name: 'home' };
})();

export default function App() {
  const [jobs, setJobs] = useState([]);
  const [status, setStatus] = useState('loading');
  const [slow, setSlow] = useState(false);
  const [query, setQuery] = useState('');
  const [area, setArea] = useState('');
  const [meta, setMeta] = useState(null);
  const [coords, setCoords] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locateMsg, setLocateMsg] = useState('');
  const [cat, setCat] = useState('All');
  const [sort, setSort] = useState('default');
  const [otp, setOtp] = useState(false);
  const [user, setUser] = useState(null);
  const [view, setView] = useState('home');
  const [intent, setIntent] = useState(null);

  const load = useCallback(async (overrides = {}) => {
    if (!navigator.onLine) return setStatus('offline');
    setStatus('loading'); setSlow(false);
    const t = setTimeout(() => setSlow(true), 4000);
    try {
      const q = [overrides.query ?? query, overrides.area ?? area].filter(Boolean).join(' ').trim();
      const c = overrides.coords !== undefined ? overrides.coords : coords;
      setJobs(await fetchJobs({ q: q || undefined, lat: c?.lat, lng: c?.lng }));
      setStatus('ready');
    } catch { setStatus(navigator.onLine ? 'error' : 'offline'); }
    finally { clearTimeout(t); }
  }, [query, area, coords]);
  useEffect(() => {
    load();
    fetchJobsMeta().then(setMeta).catch(() => setMeta(null));
    window.addEventListener('online', load);
    return () => window.removeEventListener('online', load);
    // Initial load only; search is explicit via the hero form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (isSignedIn()) fetchMe().then(setUser).catch(() => setUser(null));
    if (route.name === 'home') setSeo({
      title: 'Part-Timers — part-time jobs near you',
      description: 'Find part-time work near you or hire local help. Browse open jobs with clear pay, area and timings. No sign-in needed to browse, no fees charged to workers.',
      path: '/',
    });
  }, []);

  const signIn = (next) => {
    setIntent(next ?? null);
    if (user) setView('dashboard');
    else setOtp(true);
  };
  const shown = jobs.filter((j) => cat === 'All' || j.category === cat);
  const filtered = Boolean(query || area || cat !== 'All' || coords);
  const clearFilters = () => {
    setQuery(''); setArea(''); setCat('All'); setCoords(null); setLocateMsg('');
    load({ query: '', area: '', coords: null });
  };
  const locate = () => {
    if (!navigator.geolocation) return setLocateMsg('Location is not available on this device — type your area instead.');
    setLocating(true); setLocateMsg('');
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        const next = { lat: c.latitude, lng: c.longitude };
        setCoords(next); setLocating(false);
        setLocateMsg('Showing jobs within 25 km of you.');
        load({ coords: next });
        document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' });
      },
      () => { setLocating(false); setLocateMsg('Location permission denied — type your area instead.'); },
      { timeout: 10000 },
    );
  };
  const goEmployers = () => {
    if (route.name !== 'home') { window.location.href = '/#employers'; return; }
    setView('home');
    requestAnimationFrame(() => document.getElementById('employers')?.scrollIntoView({ behavior: 'smooth' }));
  };
  if (sort !== 'default') {
    shown.sort((a, b) => (sort === 'high'
      ? b.pay_amount_paise - a.pay_amount_paise
      : a.pay_amount_paise - b.pay_amount_paise));
  }

  return (<>
    <VpnBanner />
    <Header signIn={signIn} user={user} onEmployers={goEmployers}
      onDashboard={() => setView('dashboard')}
      onSignOut={async () => { await signOut(); setUser(null); setView('home'); }} />
    <main>
      {view === 'dashboard' && user ? (
        <Dashboard user={user} setUser={setUser} initialTab={intent} />
      ) : route.name === 'area' ? (
        <AreaPage areaSlug={route.area} categorySlug={route.category} meta={meta}
          signIn={signIn} onEmployers={goEmployers} />
      ) : route.name === 'job' ? (
        <JobPage id={route.id} signIn={signIn} />
      ) : route.name === 'employer' ? (
        user ? <PublicEmployerProfile employerId={route.id} /> : (
          <div className="card"><p>Sign in to view this employer profile.</p>
            <button className="cta" onClick={() => signIn()}>Sign in</button></div>
        )
      ) : route.name === 'static' ? (
        <StaticPage page={route.page} />
      ) : (<>
        <Hero query={query} setQuery={setQuery} area={area} setArea={setArea}
          areas={meta?.areas ?? []}
          onSearch={(a) => { load(a ? { area: a } : {}); document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }); }}
          onLocate={locate} locating={locating} locateMsg={locateMsg} />
        <ProofBand meta={meta} />
        <section id="jobs">
          <CategoryFilter categories={meta?.categories ?? []} value={cat} onChange={setCat} />
          <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="default">Default order</option>
            <option value="high">Pay: high to low</option>
            <option value="low">Pay: low to high</option>
          </select>
          <JobList status={status} jobs={shown} slow={slow} retry={() => load()} signIn={signIn}
            clear={clearFilters} filtered={filtered} onEmployers={goEmployers} />
        </section>
        <HowItWorks /><EmployerPitch signIn={signIn} /><Safety /><Earnings meta={meta} /><FAQ />
      </>)}
    </main>
    <Footer meta={meta} />
    <OtpModal open={otp} onClose={() => setOtp(false)}
      onSignedIn={(u) => { setUser(u); setOtp(false); setView('dashboard'); }} />
  </>);
}
