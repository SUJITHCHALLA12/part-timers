/**
 * Landing sections below the job list.
 * Honest at zero inventory: category chips are kinds of in-person
 * work employers can post (tapping one searches for it), never
 * counts or listings that do not exist yet.
 */
const WORK_KINDS = [
  'Shop helper', 'Delivery help', 'Café staff', 'Event staff',
  'Household help', 'Office assistant', 'Packing help', 'Tutor',
];

export function WorkKinds({ onPick }) {
  return (
    <section id="kinds" aria-labelledby="kinds-heading">
      <h2 id="kinds-heading">Kinds of part-time work</h2>
      <p>In-person shifts near you. Tap one to search open jobs for it.</p>
      <div className="chips">
        {WORK_KINDS.map((kind) => (
          <button key={kind} type="button" onClick={() => onPick(kind)}>{kind}</button>
        ))}
      </div>
    </section>
  );
}

const STEPS = [
  ['Browse near you', 'See pay, area and timings on every listing — no account needed to look.'],
  ['Apply in one tap', 'Sign in with a one-time code on WhatsApp. No password to remember.'],
  ['Get hired, then talk', 'Your phone number is shared only after the employer confirms a hire. Agree pay before your first shift.'],
];

export function LandingHow() {
  return (
    <section id="how" aria-labelledby="how-heading">
      <h2 id="how-heading">How it works</h2>
      <ol className="grid landing-steps">
        {STEPS.map(([title, text], i) => (
          <li className="card" key={title}>
            <span className="landing-step-num" aria-hidden="true">{i + 1}</span>
            <h3>{title}</h3><p>{text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const SAFETY = [
  ['No fees for workers', 'Browsing and applying are free. If anyone asks you for money to get a job, do not pay — report it instead.'],
  ['Your number stays private', 'Employers see your name and area when you apply. Contact details are exchanged only after a confirmed hire.'],
  ['Agree pay first', 'Check pay, hours and area on the listing, and confirm them with the employer before starting.'],
];

export function LandingSafety() {
  return (
    <section id="safety" aria-labelledby="safety-heading">
      <h2 id="safety-heading">Staying safe</h2>
      <div className="grid">
        {SAFETY.map(([title, text]) => (
          <div className="card" key={title}><h3>{title}</h3><p>{text}</p></div>
        ))}
      </div>
      <p><a href="/safety">Read the full safety guide</a></p>
    </section>
  );
}

const FAQS = [
  ['Do I need an account to browse?', 'No. Open jobs, pay and area are visible without signing in.'],
  ['Does Part-Timers charge workers?', 'No. Browsing and applying are free for workers, and posting is free for employers right now.'],
  ['Why are there no jobs yet?', 'Part-Timers is just getting started in your area. Employers are posting their first jobs — check back, or post one if you are hiring.'],
  ['When is my phone number shared?', 'Only after an employer confirms a hire, and only with that employer.'],
];

export function LandingFaq() {
  return (
    <section id="faq" aria-labelledby="faq-heading">
      <h2 id="faq-heading">Questions</h2>
      {FAQS.map(([q, a]) => (
        <details className="card" key={q}><summary>{q}</summary><p>{a}</p></details>
      ))}
      <p><a href="/help">More help</a></p>
    </section>
  );
}
