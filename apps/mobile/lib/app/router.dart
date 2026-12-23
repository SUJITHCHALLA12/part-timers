import 'package:go_router/go_router.dart';

import '../features/auth/login_screen.dart';
import '../features/auth/otp_screen.dart';
import '../features/auth/register_screen.dart';
import '../features/employer/applicants_screen.dart';
import '../features/employer/my_jobs_screen.dart';
import '../features/employer/post_job_screen.dart';
import '../features/profile/profile_screen.dart';
import '../features/profile/profile_edit_screen.dart';
import '../features/profile/account_info_screen.dart';
import '../features/profile/settings_screen.dart';
import '../features/worker/job_detail_screen.dart';
import '../features/worker/job_list_screen.dart';
import '../features/worker/my_applications_screen.dart';

/// Route names mirroring the website sections in the AGENTS plan:
/// jobs, applications, post-job and profile, plus auth entry points.
final GoRouter appRouter = GoRouter(
  initialLocation: '/login',
  routes: [
    GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
    GoRoute(path: '/register', builder: (context, state) => const RegisterScreen()),
    GoRoute(path: '/otp', builder: (context, state) => const OtpScreen()),
    GoRoute(path: '/jobs', builder: (context, state) => const JobListScreen()),
    GoRoute(path: '/jobs/:id', builder: (context, state) => JobDetailScreen(jobId: state.pathParameters['id'] ?? '')),
    GoRoute(path: '/applications', builder: (context, state) => const MyApplicationsScreen()),
    GoRoute(path: '/post-job', builder: (context, state) => const PostJobScreen()),
    GoRoute(path: '/my-jobs', builder: (context, state) => const MyJobsScreen()),
    GoRoute(path: '/my-jobs/:id/applicants', builder: (context, state) => ApplicantsScreen(jobId: state.pathParameters['id'] ?? '')),
    GoRoute(path: '/profile', builder: (context, state) => const ProfileScreen()),
    GoRoute(path: '/profile/edit', builder: (context, state) => const ProfileEditScreen()),
    GoRoute(path: '/account', builder: (context, state) => const AccountInfoScreen()),
    GoRoute(path: '/settings', builder: (context, state) => const SettingsScreen()),
  ],
);
