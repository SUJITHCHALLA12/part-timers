function StateScreen({ icon, title, message, actionLabel, onAction, spinning = false }) {
  return (
    <div className="card mx-auto my-5 max-w-md text-center shadow-sm" role="status">
      <div className="card-body p-8">
        <div className="mb-3 text-5xl" aria-hidden="true">
          {spinning ? <span className="spinner-border text-primary" /> : icon}
        </div>
        <h2 className="card-title h4 font-semibold">{title}</h2>
        <p className="card-text text-secondary">{message}</p>
        {actionLabel && (
          <button type="button" className="btn btn-primary mt-2" onClick={onAction}>{actionLabel}</button>
        )}
      </div>
    </div>
  );
}

export const OfflineState = ({ onRetry }) => (
  <StateScreen icon="📴" title="No internet connection"
    message="You appear to be offline. Check your connection and try again."
    actionLabel="Retry" onAction={onRetry} />
);

export const SlowState = () => (
  <StateScreen spinning title="Slow connection"
    message="This is taking longer than usual. Please wait while we load the latest jobs…" />
);

export const EmptyState = ({ onClear }) => (
  <StateScreen icon="🔍" title="No jobs found"
    message="No open jobs match your search right now. Try a different keyword or category."
    actionLabel="Clear search" onAction={onClear} />
);

export const ErrorState = ({ message, onRetry }) => (
  <StateScreen icon="⚠️" title="Something went wrong" message={message}
    actionLabel="Retry" onAction={onRetry} />
);
