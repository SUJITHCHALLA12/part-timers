import { useEffect, useState } from 'react';
import { fetchJob, fetchJobs } from '../api.js';
import { jobJsonLd, setSeo, slugify, titleCase } from '../seo.js';
import { JobCard } from './sections.jsx';

/** Indexable area (/jobs/tadipatri) and area+category landing page.
 *  Only linked from footer/sitemap when real open jobs exist there;
 *  direct visits to empty combos get an honest empty state, not spam. */
export function AreaPage({ areaSlug, categorySlug, meta, signIn, onEmployers }) {
  const area = meta?.areas.find((a) => slugify(a.area) === areaSlug)?.area || titleCase(areaSlug);
  const category = categorySlug
    ? meta?.categories.find((c) => slugify(c.category) === categorySlug)?.category || titleCase(categorySlug)
    : null;
  const [jobs, setJobs] = useState(null);
  const [error, setError] = useState(false);
  const heading = category
    ? `${category} part-time jobs in ${area}`
    : `Part-time jobs in ${area}`;
  useEffect(() => {
    setSeo({
      title: `${heading} — Part-Timers`,
      description: `Open ${category ? `${category} ` : ''}part-time jobs in ${area} with clear pay and timings. Browse without signing in; no fees for workers.`,
      path: `/jobs/${areaSlug}${categorySlug ? `/${categorySlug}` : ''}`,
    });
    fetchJobs({ q: area, category: category || undefined })
      .then((all) => setJobs(all.filter((j) => slugify(j.area) === areaSlug
        && (!categorySlug || slugify(j.category) === categorySlug))))
      .catch(() => setError(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaSlug, categorySlug]);
  return (
    <section>
      <h1>{heading}</h1>
      <p>Local part-time work in {area} — pay, area and timings shown up front.
        No sign-in needed to browse, and workers are never charged a fee.</p>
      {error && <div className="card"><p>Jobs could not be loaded.</p>
        <button onClick={() => window.location.reload()}>Retry</button></div>}
      {!error && jobs === null && <div className="grid">{[1, 2, 3].map((i) => <div key={i} className="card skeleton" />)}</div>}
      {jobs?.length > 0 && <div className="grid">
        {jobs.map((j) => <JobCard key={j.id} job={j} onApply={() => signIn('apply')} />)}</div>}
      {jobs?.length === 0 && <div className="card">
        <h2>No open {category ? `${category} ` : ''}jobs in {area} right now</h2>
        <p>Employers here have not posted yet. Browse <a href="/">all open jobs</a>,
          or if you are hiring in {area}, be the first listing workers will see.</p>
        <button className="cta" onClick={onEmployers}>Post a job — it is free</button></div>}
    </section>
  );
}

/** Shareable single-job page (/job/:id) with JobPosting structured data. */
export function JobPage({ id, signIn }) {
  const [job, setJob] = useState(null);
  const [state, setState] = useState('loading');
  useEffect(() => {
    fetchJob(id).then((j) => {
      setJob(j); setState('ready');
      setSeo({
        title: `${j.title} in ${j.area} — ₹${(j.pay_amount_paise / 100).toLocaleString('en-IN')}/${j.pay_period} | Part-Timers`,
        description: `${j.title} in ${j.area}. Pay ₹${(j.pay_amount_paise / 100).toLocaleString('en-IN')} per ${j.pay_period}. Apply on Part-Timers — no fees for workers.`,
        path: `/job/${j.id}`, jsonLd: jobJsonLd(j),
      });
    }).catch(() => setState('missing'));
  }, [id]);
  if (state === 'loading') return <div className="card skeleton" />;
  if (state === 'missing') return <section className="card"><h1>This job is no longer open</h1>
    <p>It may have been filled or closed. <a href="/">Browse current open jobs</a>.</p></section>;
  const shareText = encodeURIComponent(`${job.title} in ${job.area} — ₹${job.pay_amount_paise / 100}/${job.pay_period}. ${window.location.origin}/job/${job.id}`);
  return (
    <section>
      <JobCard job={job} onApply={() => signIn('apply')} />
      <p><a className="cta share" target="_blank" rel="noreferrer"
        href={`https://wa.me/?text=${shareText}`}>Share on WhatsApp</a>{' '}
        <a href={`/jobs/${slugify(job.area)}`}>More jobs in {job.area}</a></p>
    </section>
  );
}

const STATIC = {
  safety: ['Safety on Part-Timers', [
    ['No fees for workers', 'Browsing and applying are free. If anyone asks you for money to get a job, do not pay — that is not Part-Timers.'],
    ['Your number stays private', 'Employers see your name and area when you apply. Your phone number is shared only after a confirmed hire, and only with that employer.'],
    ['Agree pay before you start', 'Check pay, hours and area on the listing and confirm them with the employer before your first shift. Meet at the workplace, and tell someone where you are going.'],
    ['Honest listings', 'Employers are asked for honest pay, exact area and shift days. Listings that mislead can be closed.'],
  ]],
  terms: ['Terms of use', [
    ['What Part-Timers is', 'A location-first platform connecting workers with local part-time, in-person jobs in India. Part-Timers is not the employer; the hiring employer is responsible for pay and workplace conditions.'],
    ['Accounts', 'Sign-in uses a one-time code sent to your phone. Keep your phone secure; activity on your account is yours.'],
    ['Listings and applications', 'Employers must post honest pay, area and timings. Workers must apply with accurate details. Misleading listings or applications may be removed.'],
    ['Fees', 'Browsing and applying are free for workers. Posting a job is free for employers right now; if that changes, it will be stated before you post.'],
    ['Pay', 'Pay is agreed between worker and employer and paid by the employer. Confirm pay and hours before starting work.'],
  ]],
  privacy: ['Privacy', [
    ['What we store', 'Your phone number for sign-in, your profile name and area, jobs you post, and applications you make. Job coordinates are used for nearby matching; other users see only approximate distance.'],
    ['What others see', 'Employers see an applicant\'s name and area. Phone numbers are exchanged only after a confirmed hire.'],
    ['What we do not do', 'We do not sell personal data. We do not charge workers.'],
    ['Your choices', 'You can stop using Part-Timers at any time. Signed-out browsing needs no account.'],
  ]],
  help: ['Help', [
    ['Browsing jobs', 'Open jobs, pay and areas are visible without an account. Use search, area chips, or "Use my location" to narrow down.'],
    ['Applying', 'Tap Apply and sign in with the one-time code sent to your phone on WhatsApp.'],
    ['Posting a job', 'Tap Post a job, sign in, and add title, pay, area and timings. Posting is free right now.'],
    ['Something wrong?', 'If a listing asks workers for money or looks misleading, do not pay and do not share documents. Close the listing and browse other jobs.'],
  ]],
};

export function StaticPage({ page }) {
  const [title, blocks] = STATIC[page];
  useEffect(() => {
    setSeo({ title: `${title} — Part-Timers`,
      description: `${title} for Part-Timers, local part-time work in India.`, path: `/${page}` });
  }, [page, title]);
  return (
    <section><h1>{title}</h1>
      {blocks.map(([h, d]) => <div className="card" key={h}><h2>{h}</h2><p>{d}</p></div>)}
    </section>
  );
}
