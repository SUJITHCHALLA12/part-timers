import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'features/account/screens.dart';
import 'features/auth/login_screen.dart';
import 'features/employer/data.dart';
import 'features/employer/screens.dart';
import 'features/jobs/data.dart';
import 'features/jobs/screens.dart';
import 'features/onboarding/start_gate.dart';
import 'features/payments/screens.dart';
import 'features/profiles/screens.dart';
import 'features/worker/screens.dart';
import 'theme.dart';

void main() => runApp(const PartTimersApp());

class PartTimersApp extends StatelessWidget {
  const PartTimersApp({super.key});
  @override
  Widget build(BuildContext context) =>
      ProviderScope(child: MaterialApp.router(title: 'Part-Timers', theme: appTheme, routerConfig: _router));
}

/// Inner screens reached by deep link (nothing to pop) go Home on back
/// instead of exiting the app. Pushed screens pop normally.
Widget _inner(Widget child) => _BackFallback(child);

class _BackFallback extends StatelessWidget {
  const _BackFallback(this.child);
  final Widget child;
  @override
  Widget build(BuildContext context) => PopScope(
        canPop: context.canPop(),
        onPopInvokedWithResult: (didPop, _) {
          if (!didPop) context.go('/');
        },
        child: child,
      );
}

final _router = GoRouter(routes: [
  GoRoute(path: '/', builder: (_, __) => const StartGate()),
  GoRoute(path: '/login', builder: (_, __) => _inner(const OtpLoginScreen())),
  GoRoute(
    path: '/job',
    redirect: (_, s) => s.extra is GuestJob ? null : '/',
    builder: (_, s) => _inner(GuestJobDetail(s.extra! as GuestJob)),
  ),
  GoRoute(path: '/profile-setup', builder: (_, __) => _inner(const ProfileSetupScreen())),
  GoRoute(path: '/quick-start', builder: (_, __) => _inner(const QuickStartScreen())),
  GoRoute(path: '/my-profile', builder: (_, __) => _inner(const MyProfileScreen())),
  GoRoute(path: '/worker-profile', builder: (_, __) => _inner(const WorkerProfileScreen())),
  GoRoute(path: '/apply-gate', builder: (_, __) => _inner(const WorkerProfileScreen(gate: true))),
  GoRoute(path: '/employer-profile', builder: (_, __) => _inner(const EmployerProfileScreen())),
  GoRoute(path: '/post-gate', builder: (_, __) => _inner(const EmployerProfileScreen(gate: true))),
  GoRoute(path: '/availability', builder: (_, __) => _inner(const AvailabilityScreen())),
  GoRoute(
    path: '/applicant-profile/:applicationId',
    builder: (_, state) => _inner(PublicWorkerProfileScreen(
        applicationId: state.pathParameters['applicationId']!)),
  ),
  GoRoute(
    path: '/employer-profile/:employerId',
    builder: (_, state) => _inner(PublicEmployerProfileScreen(
        employerId: state.pathParameters['employerId']!)),
  ),
  GoRoute(path: '/applications', builder: (_, __) => _inner(const ApplicationsScreen())),
  GoRoute(path: '/saved', builder: (_, __) => _inner(const SavedJobsScreen())),
  GoRoute(path: '/employer', builder: (_, __) => _inner(const EmployerDashboard())),
  GoRoute(path: '/post-job', builder: (_, __) => _inner(const PostJobScreen())),
  GoRoute(path: '/my-posts', builder: (_, __) => _inner(const MyPostsScreen())),
  GoRoute(path: '/applicants', builder: (_, __) => _inner(const ApplicantsScreen())),
  GoRoute(
    path: '/applicants/:jobId',
    builder: (_, state) => _inner(ApplicantsScreen(
      jobId: state.pathParameters['jobId'],
      jobTitle: state.extra is EmployerJob ? (state.extra! as EmployerJob).title : null,
    )),
  ),
  GoRoute(path: '/notifications', builder: (_, __) => _inner(const NotificationsScreen())),
  GoRoute(path: '/earnings', builder: (_, __) => _inner(const EarningsScreen())),
  GoRoute(path: '/payment-details', builder: (_, __) => _inner(const PaymentDetailsScreen())),
  GoRoute(path: '/settings', builder: (_, __) => _inner(const SettingsScreen())),
]);
