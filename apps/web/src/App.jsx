import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchJobs, fetchJobsMeta, fetchMe, isSignedIn, signOut } from './api.js';
import OtpModal from './components/OtpModal.jsx';
import LandingEmpty from './components/LandingEmpty.jsx';
import { WorkKinds, LandingHow, LandingSafety, LandingFaq } from './components/LandingSections.jsx';
import VpnBanner from './components/VpnBanner.jsx';
import Dashboard from './components/Dashboard.jsx';
import { Header, Hero, ProofBand, CategoryFilter, JobList, EmployerPitch, Earnings, Footer } from './components/sections.jsx';
import { AreaPage, JobPage, StaticPage } from './components/pages.jsx';
import { PublicEmployerProfile } from './components/Profiles.jsx';
import { HOME_SEO, setSeo } from './seo.js';
import { syncPushRegistration } from './push.js';

const route = (() => {
  const parts = window.location.pathname.split('/').filter(Boolean);
  if (!parts.length) return { name: 'home' };
  if (parts[0] === 'jobs' && parts[1]) return { name: 'area', area: parts[1], category: parts[2] };
  if (parts[0] === 'job' && parts[1]) return { name: 'job', id: parts[1] };
  if (parts[0] === 'employer' && parts[1]) return { name: 'employer', id: parts[1] };
  if (['safety', 'terms', 'privacy', 'help'].includes(parts[0]) && !parts[1]) return { name: 'static', page: parts[0] };
  return { name: 'notfound' };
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
  const [kind, setKind] = useState('');
  const [sort, setSort] = useState('default');
  const [otp, setOtp] = useState(false);
  const [loginMode, setLoginMode] = useState(() => {
    try { return localStorage.getItem('pt_dashboard_mode') === 'client' ? 'client' : 'worker'; }
    catch { return 'worker'; }
  });
  const [user, setUser] = useState(null);
  const [view, setView] = useState('home');
  // Push deep links land on /?tab=notifications (or messages).
  const tabParam = new URLSearchParams(window.location.search).get('tab');
  const [intent, setIntent] = useState(
    ['notifications', 'messages', 'worker', 'saved', 'employer',
      'profile', 'earnings', 'payments'].includes(tabParam) ? tabParam : null);
  const [intentSeq, setIntentSeq] = useState(0);
  const loadSeq = useRef(0);

  const load = useCallback(async (overrides = {}) => {
    const seq = ++loadSeq.current;
    if (!navigator.onLine) return setStatus('offline');
    setStatus('loading'); setSlow(false);
    const t = setTimeout(() => { if (seq === loadSeq.current) setSlow(true); }, 4000);
    try {
      const q = [overrides.query ?? query, overrides.area ?? area].filter(Boolean).join(' ').trim();
      const c = overrides.coords !== undefined ? overrides.coords : coords;
      const next = await fetchJobs({ q: q || undefined, lat: c?.lat, lng: c?.lng });
      if (seq !== loadSeq.current) return; // a newer search already won
      setJobs(next);
      setStatus('ready');
    } catch {
      if (seq === loadSeq.current) setStatus(navigator.onLine ? 'error' : 'offline');
    } finally { clearTimeout(t); }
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
    // Signed-in home is the dashboard feed (like Fiverr/Upwork); the
    // marketing landing is for signed-out visitors. An explicit anchor
    // (/#how, /#employers…) still opens the landing section asked for.
    if (isSignedIn()) fetchMe().then((u) => {
      setUser(u);
      syncPushRegistration();
      if (route.name === 'home' && !window.location.hash) setView('dashboard');
    }).catch(() => setUser(null));
    if (route.name === 'home') setSeo(HOME_SEO);
    // Arriving via /#employers etc.: the target renders after mount, so
    // the browser's own anchor jump has already missed it.
    if (window.location.hash) {
      const id = window.location.hash.slice(1);
      requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView());
    }
  }, []);

  const signIn = (next, mode) => {
    if (mode) {
      setLoginMode(mode);
      try { localStorage.setItem('pt_dashboard_mode', mode); } catch { /* private mode */ }
    }
    setIntent(next ?? null);
    setIntentSeq((s) => s + 1);
    if (user) setView('dashboard');
    else setOtp(true);
  };
  const shown = jobs.filter((j) => cat === 'All' || j.category === cat);
  const filtered = Boolean(query || area || cat !== 'All' || coords);
  const clearFilters = () => {
    setQuery(''); setArea(''); setCat('All'); setKind(''); setCoords(null); setLocateMsg('');
    load({ query: '', area: '', coords: null });
  };
  const locate = () => {
    if (!navigator.geolocation) return setLocateMsg('Location is not available on this device — type your area instead.');
    setLocating(true); setLocateMsg('');
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => {
        // Coarse only (~110 m): exact position never leaves the device.
        const next = { lat: Number(c.latitude.toFixed(3)), lng: Number(c.longitude.toFixed(3)) };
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
    if (user) { setLoginMode('client'); try { localStorage.setItem('pt_dashboard_mode', 'client'); } catch { /* private mode */ } setIntent('post'); setIntentSeq((s) => s + 1); setView('dashboard'); return; }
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
    <a className="skip-link" href="#main">Skip to content</a>
    <VpnBanner />
    <Header signIn={signIn} user={user} onEmployers={goEmployers}
      onDashboard={() => setView('dashboard')}
      onSignOut={async () => { await signOut(); setUser(null); setView('home'); }} />
    <main id="main">
      {view === 'dashboard' && user ? (
        <Dashboard key={`${intent ?? 'home'}-${intentSeq}`} user={user} setUser={setUser} initialTab={intent} />
      ) : route.name === 'area' ? (
        <AreaPage areaSlug={route.area} categorySlug={route.category} meta={meta}
          signIn={signIn} onEmployers={goEmployers} />
      ) : route.name === 'job' ? (
        <JobPage id={route.id} signIn={signIn} />
      ) : route.name === 'employer' ? (
        user ? <PublicEmployerProfile employerId={route.id} /> : (
          <div className="card"><h1>Employer profile</h1>
            <p>Sign in to view this employer profile.</p>
            <button className="cta" onClick={() => signIn()}>Sign in</button></div>
        )
      ) : route.name === 'static' ? (
        <StaticPage page={route.page} />
      ) : route.name === 'notfound' ? (
        <div className="card notfound"><h1>Page not found</h1>
          <p>That page does not exist. Browse open jobs or post one instead.</p>
          <p><a className="cta share" href="/#jobs">See open jobs</a>{' '}
            <button className="cta" onClick={goEmployers}>Post a job</button></p></div>
      ) : (<>
        <Hero query={query} setQuery={setQuery} area={area} setArea={setArea} categories={meta?.categories ?? []}
          areas={meta?.areas ?? []}
          onSearch={(a) => { load(a ? { area: a } : {}); document.getElementById('jobs')?.scrollIntoView({ behavior: 'smooth' }); }}
          locationOn={Boolean(coords)} locating={locating} locateMsg={locateMsg}
          onLocationToggle={(on) => {
            if (on) locate();
            else { setCoords(null); setLocateMsg(''); load({ coords: null }); }
          }} />
        <ProofBand meta={meta} />
        <WorkKinds selected={kind} onPick={(term) => { const next = term === kind ? '' : term; setKind(next); setQuery(next); load({ query: next }); }} />
        <section id="jobs" aria-labelledby="jobs-heading">
          <h2 id="jobs-heading">Open jobs</h2>
          {status === 'ready' && (
            <p role="status">{shown.length === 1 ? '1 job found' : `${shown.length} jobs found`}</p>
          )}
          {jobs.length > 0 && (<>
            {(meta?.categories?.length ?? 0) > 0 && (
              <CategoryFilter categories={meta.categories} value={cat} onChange={setCat} />
            )}
            <label className="sort-label">Sort by{' '}
              <select aria-label="Sort jobs" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="default">Default order</option>
                <option value="high">Pay: high to low</option>
                <option value="low">Pay: low to high</option>
              </select>
            </label>
          </>)}
          {status === 'ready' && !jobs.length && !filtered ? (
            <LandingEmpty onEmployers={goEmployers} />
          ) : (
            <JobList status={status} jobs={shown} slow={slow} retry={() => load()} signIn={signIn}
              clear={clearFilters} filtered={filtered} onEmployers={goEmployers} />
          )}
        </section>
        <LandingHow /><EmployerPitch signIn={signIn} /><LandingSafety /><Earnings meta={meta} /><LandingFaq />
      </>)}
    </main>
    <Footer meta={meta} />
    <OtpModal open={otp} onClose={() => setOtp(false)}
      mode={loginMode} onModeChange={setLoginMode}
      onSignedIn={(u) => {
        setUser(u); setOtp(false);
        setIntent(loginMode === 'client' ? 'post' : 'jobs');
        setIntentSeq((s) => s + 1);
        setView('dashboard');
        syncPushRegistration();
      }} />
  </>);
}
