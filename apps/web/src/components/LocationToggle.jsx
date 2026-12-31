// Location on/off as a switch, not a button. Consent-first: turning it
// on is the only thing that reads device location; turning it off clears
// the coarse coordinates. Exact position never leaves the device.
export default function LocationToggle({ on, busy, onChange, label = 'Location', hint }) {
  return (
    <div className="location-toggle-row">
      <button type="button" role="switch" aria-checked={on} disabled={busy}
        className={`location-toggle${on ? ' is-on' : ''}`}
        aria-label={`${label} ${on ? 'on' : 'off'}`}
        onClick={() => onChange(!on)}>
        <span className="location-toggle-track" aria-hidden="true">
          <span className="location-toggle-thumb" />
        </span>
        <span>{label} {busy ? '…' : on ? 'on' : 'off'}</span>
      </button>
      {hint && <span role="status">{hint}</span>}
    </div>
  );
}
