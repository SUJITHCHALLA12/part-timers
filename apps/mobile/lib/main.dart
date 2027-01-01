import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'features/account/screens.dart';
import 'features/account/security.dart';
import 'features/auth/login_screen.dart';
import 'features/connects/screens.dart';
import 'features/employer/data.dart';
import 'features/employer/screens.dart';
import 'features/jobs/data.dart';
import 'features/jobs/screens.dart';
import 'features/onboarding/post_login_onboarding.dart';
import 'features/onboarding/start_gate.dart';
import 'features/payments/screens.dart';
import 'features/profiles/screens.dart';
import 'features/worker/screens.dart';
import 'services/push_client.dart';
import 'theme.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const PartTimersApp());
  // Route taps on delivered pushes; no-op until Firebase is
  // configured for this build. Permission is never asked here.
  registerPushSyncHook();
  PushClient().handleOpened((route) => _router.go(route));
}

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

/// Unknown deep link: explain and offer Home instead of an error screen.
class _NotFoundScreen extends StatelessWidget {
  const _NotFoundScreen();
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Part-Timers')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.search_off_outlined, size: 48),
              const SizedBox(height: 16),
              Text('Page not found',
                  style: Theme.of(context).textTheme.headlineSmall),
              const SizedBox(height: 8),
              const Text('That link does not lead anywhere in Part-Timers.',
                  textAlign: TextAlign.center),
              const SizedBox(height: 24),
              FilledButton(
                onPressed: () => context.go('/'),
                style: FilledButton.styleFrom(
                    minimumSize: const Size.fromHeight(52)),
                child: const Text('Go to jobs'),
              ),
            ]),
          ),
        ),
      );
}

final _router = GoRouter(
  errorBuilder: (_, __) => const _NotFoundScreen(),
  routes: [
  GoRoute(path: '/', builder: (_, __) => const StartGate()),
  GoRoute(
    path: '/login',
    builder: (_, state) => _inner(OtpLoginScreen(
        initialMode: state.uri.queryParameters['as'])),
  ),
  GoRoute(
    path: '/onboarding',
    builder: (_, state) => _inner(PostLoginOnboardingScreen(
        mode: state.uri.queryParameters['as'] == 'client'
            ? 'client'
            : 'worker')),
  ),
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
  // Distinct dashboards per role: worker finds work, client hires.
  // '/employer' stays as the old name for the client dashboard.
  GoRoute(path: '/worker', builder: (_, __) => _inner(const WorkerDashboard())),
  GoRoute(path: '/client', builder: (_, __) => _inner(const ClientDashboard())),
  GoRoute(path: '/employer', builder: (_, __) => _inner(const EmployerDashboard())),
  GoRoute(path: '/connects', builder: (_, __) => _inner(const ConnectsScreen())),
  GoRoute(path: '/clients', builder: (_, __) => _inner(const ClientsScreen())),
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
  GoRoute(path: '/security', builder: (_, __) => _inner(const SecurityScreen())),
  ],
);
