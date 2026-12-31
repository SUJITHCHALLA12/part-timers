/**
 * Honest zero-inventory landing state.
 * Shown only when the API confirms there are no open jobs and the
 * visitor has not filtered anything: no invented listings, counts,
 * pay figures or testimonials. Employers get the first-listing
 * invitation; workers get what happens next and safety basics.
 */
export default function LandingEmpty({ onEmployers }) {
  return (
    <div className="card landing-empty" role="status">
      <p className="landing-empty-badge">Just getting started</p>
      <h3>No open jobs yet</h3>
      <p>
        Employers near you have not posted their first jobs. When they do,
        every listing here will show clear pay, area and timings before you
        sign in — and workers are never charged a fee.
      </p>
      <div className="landing-empty-actions">
        <button className="cta" onClick={onEmployers}>
          Hiring? Post the first job — free
        </button>
        <a href="#how">How it works</a>
        <a href="/safety">Staying safe</a>
      </div>
      <ul className="landing-empty-points">
        <li>Browse without an account when jobs arrive</li>
        <li>Your phone number is shared only after a confirmed hire</li>
        <li>Agree pay with the employer before your first shift</li>
      </ul>
    </div>
  );
}
