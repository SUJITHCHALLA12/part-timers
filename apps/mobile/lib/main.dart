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

final _router = GoRouter(routes: [
  GoRoute(path: '/', builder: (_, __) => const StartGate()),
  GoRoute(path: '/login', builder: (_, __) => const OtpLoginScreen()),
  GoRoute(
    path: '/job',
    redirect: (_, s) => s.extra is GuestJob ? null : '/',
    builder: (_, s) => GuestJobDetail(s.extra! as GuestJob),
  ),
  GoRoute(path: '/profile-setup', builder: (_, __) => const ProfileSetupScreen()),
  GoRoute(path: '/quick-start', builder: (_, __) => const QuickStartScreen()),
  GoRoute(path: '/my-profile', builder: (_, __) => const MyProfileScreen()),
  GoRoute(path: '/worker-profile', builder: (_, __) => const WorkerProfileScreen()),
  GoRoute(path: '/apply-gate', builder: (_, __) => const WorkerProfileScreen(gate: true)),
  GoRoute(path: '/employer-profile', builder: (_, __) => const EmployerProfileScreen()),
  GoRoute(path: '/post-gate', builder: (_, __) => const EmployerProfileScreen(gate: true)),
  GoRoute(path: '/availability', builder: (_, __) => const AvailabilityScreen()),
  GoRoute(
    path: '/applicant-profile/:applicationId',
    builder: (_, state) => PublicWorkerProfileScreen(
        applicationId: state.pathParameters['applicationId']!),
  ),
  GoRoute(
    path: '/employer-profile/:employerId',
    builder: (_, state) => PublicEmployerProfileScreen(
        employerId: state.pathParameters['employerId']!),
  ),
  GoRoute(path: '/applications', builder: (_, __) => const ApplicationsScreen()),
  GoRoute(path: '/saved', builder: (_, __) => const SavedJobsScreen()),
  GoRoute(path: '/employer', builder: (_, __) => const EmployerDashboard()),
  GoRoute(path: '/post-job', builder: (_, __) => const PostJobScreen()),
  GoRoute(path: '/my-posts', builder: (_, __) => const MyPostsScreen()),
  GoRoute(path: '/applicants', builder: (_, __) => const ApplicantsScreen()),
  GoRoute(
    path: '/applicants/:jobId',
    builder: (_, state) => ApplicantsScreen(
      jobId: state.pathParameters['jobId'],
      jobTitle: state.extra is EmployerJob ? (state.extra! as EmployerJob).title : null,
    ),
  ),
  GoRoute(path: '/notifications', builder: (_, __) => const NotificationsScreen()),
  GoRoute(path: '/earnings', builder: (_, __) => const EarningsScreen()),
  GoRoute(path: '/settings', builder: (_, __) => const SettingsScreen()),
]);
