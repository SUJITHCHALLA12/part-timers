/// Role vocabulary shared by the worker and client dashboards.
///
/// The API historically used `worker` / `employer` / `both`; the hiring
/// side is now presented as the *client*. `client` is accepted as an
/// alias of `employer` so either spelling from the API routes to the
/// same, distinct client dashboard. A null role means "not known yet"
/// (offline session restore) and must not lock anyone out of a screen:
/// the server still has the final say on every request.
bool isWorkerOnlyRole(String? role) => role == 'worker';

bool isClientOnlyRole(String? role) => role == 'client' || role == 'employer';

/// Can hire help / open the client dashboard as a client (not just the
/// opt-in "turn on hiring" prompt shown to worker-only accounts).
bool canHireRole(String? role) => isClientOnlyRole(role) || role == 'both';

/// Can find work / open the worker dashboard as a worker.
bool canWorkRole(String? role) => isWorkerOnlyRole(role) || role == 'both';

String roleLabel(String? role) => switch (role) {
      'worker' => 'Worker',
      'client' || 'employer' => 'Client',
      'both' => 'Worker and client',
      _ => 'Signed in',
    };
