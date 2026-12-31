/**
 * Landing sections below the job list.
 * Honest at zero inventory: categories are kinds of in-person work
 * employers can post (tapping one filters/searches), never counts
 * or listings that do not exist yet.
 * Flipkart-style slider: small icon tile, name below, edge glow on
 * the selected category.
 */
const ICONS = {
  all: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  delivery: 'M3 7h11v8H3zM14 10h4l3 3v2h-7zM7 18a2 2 0 1 0 0 .01M17 18a2 2 0 1 0 0 .01',
  shop: 'M4 7l1-3h14l1 3M4 7v13h16V7M4 7h16M9 20v-6h6v6',
  cafe: 'M5 9h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 10h2a3 3 0 0 1 0 6h-2M8 3v3M12 3v3',
  clean: 'M12 3l1.5 4.5L18 9l-4.5 1.5L12 15l-1.5-4.5L6 9l4.5-1.5zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  cook: 'M4 11h16M5 11a7 7 0 0 1 14 0M12 4V2M3 15h18M6 19h12',
  tutor: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19a2 2 0 0 1 2-2h13',
  event: 'M5 21V4m0 1h12l-2.5 3.5L17 12H5',
  drive: 'M5 16l1.5-6A2 2 0 0 1 8.4 8.5h7.2a2 2 0 0 1 1.9 1.5L19 16M5 16h14M5 16v3M19 16v3M7.5 13h.01M16.5 13h.01',
  pack: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  farm: 'M12 21v-8M12 13c0-4 3-7 8-7 0 5-3 8-8 7zM12 13c0-4-3-7-8-7 0 5 3 8 8 7z',
  build: 'M14 7a4 4 0 0 1 5.6-3.6L16 7l1 1 3.6-3.6A4 4 0 0 1 17 10L8.5 18.5a2.1 2.1 0 0 1-3-3z',
  home: 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6',
  office: 'M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 10h4v11M2 21h20M8 7h2m-2 4h2m-2 4h2',
};
export const WORK_KINDS = [
  ['All', 'all', ''], ['Delivery', 'delivery', 'Delivery'], ['Shop helper', 'shop', 'Shop helper'],
  ['Café staff', 'cafe', 'Café'], ['Cleaning', 'clean', 'Cleaning'], ['Cooking', 'cook', 'Cooking'],
  ['Tutoring', 'tutor', 'Tutoring'], ['Event help', 'event', 'Event'], ['Driving', 'drive', 'Driving'],
  ['Packing', 'pack', 'Packing'], ['Farm work', 'farm', 'Farm'], ['Construction', 'build', 'Construction'],
  ['Household', 'home', 'Household'], ['Office', 'office', 'Office'],
];

export function WorkKinds({ selected, onPick }) {
  return (
    <section id="kinds" aria-labelledby="kinds-heading">
      <h2 id="kinds-heading">Kinds of part-time work</h2>
      <div className="category-slider" role="group" aria-label="Job categories">
        {WORK_KINDS.map(([name, icon, term]) => {
          const active = (selected || '') === term;
          return (
            <button key={name} type="button" aria-pressed={active}
              className={`category-tile${active ? ' category-tile--active' : ''}`}
              onClick={() => onPick(term)}>
              <span className="category-tile-img" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
                  strokeLinecap="round" strokeLinejoin="round"><path d={ICONS[icon]} /></svg>
              </span>
              <span className="category-tile-name">{name}</span>
            </button>
          );
        })}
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
