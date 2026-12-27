import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// STUB DATA LAYER — Phase 3 backend does not exist yet.
///
/// Complete UI over this clearly labelled in-memory mock repository.
/// Sample rows are prefixed "[Sample]" and must never be shown as real.
/// Expected Phase 3 API contract (replace this file's providers then):
///   GET    /api/v1/me/profile            -> profile below
///   PUT    /api/v1/me/profile            {name, role, area, categories, availability}
///   GET    /api/v1/me/applications       -> [Application]
///   POST   /api/v1/jobs/:id/apply
///   POST   /api/v1/applications/:id/withdraw
///   GET    /api/v1/me/saved-jobs         POST/DELETE /api/v1/jobs/:id/save
///   GET    /api/v1/me/posts              POST /api/v1/jobs
///   PATCH  /api/v1/jobs/:id              (edit/close/repost/mark-filled)
///   GET    /api/v1/jobs/:id/applicants   (no phone/exact address pre-hire)
///   POST   /api/v1/applications/:id/shortlist|hire|reject
/// Messages, notifications and earnings have no backend at all yet
/// (Phase 6 / later); those screens are honest labelled stubs.

const stubBanner = 'Sample data — this part is not connected yet.';

class StubBanner extends StatelessWidget {
  const StubBanner({super.key});
  @override
  Widget build(BuildContext context) => const Card(
        color: Color(0xFFFFF3E0),
        child: ListTile(
          leading: Icon(Icons.info_outline),
          title: Text(stubBanner),
          subtitle: Text('Actions here stay on this phone only.'),
        ),
      );
}

class Profile {
  const Profile({this.name = '', this.role = 'worker', this.area = '', this.categories = const [], this.availability = ''});
  final String name, role, area, availability;
  final List<String> categories;
  Profile copyWith({String? name, String? role, String? area, List<String>? categories, String? availability}) => Profile(
        name: name ?? this.name,
        role: role ?? this.role,
        area: area ?? this.area,
        categories: categories ?? this.categories,
        availability: availability ?? this.availability,
      );
  bool get complete => name.isNotEmpty && area.isNotEmpty;
}

class Application {
  const Application({required this.id, required this.title, required this.pay, required this.area, required this.status});
  final String id, title, pay, area, status;
  Application withStatus(String s) => Application(id: id, title: title, pay: pay, area: area, status: s);
}

class Post {
  const Post({required this.id, required this.title, required this.category, required this.pay, required this.area, required this.status, required this.applicants});
  final String id, title, category, pay, area, status;
  final int applicants;
  Post copyWith({String? title, String? status, int? applicants}) => Post(
        id: id, title: title ?? this.title, category: category, pay: pay, area: area,
        status: status ?? this.status, applicants: applicants ?? this.applicants);
}

class Applicant {
  const Applicant({required this.id, required this.name, required this.area, required this.distanceKm, required this.rating, required this.availability, required this.status});
  final String id, name, area, availability, status;
  final double distanceKm, rating;
  Applicant withStatus(String s) => Applicant(id: id, name: name, area: area, distanceKm: distanceKm, rating: rating, availability: availability, status: s);
}

class StubState {
  const StubState({required this.profile, required this.applications, required this.savedIds, required this.posts, required this.applicants});
  final Profile profile;
  final List<Application> applications;
  final Set<String> savedIds;
  final List<Post> posts;
  final List<Applicant> applicants;
  StubState copyWith({Profile? profile, List<Application>? applications, Set<String>? savedIds, List<Post>? posts, List<Applicant>? applicants}) =>
      StubState(
        profile: profile ?? this.profile,
        applications: applications ?? this.applications,
        savedIds: savedIds ?? this.savedIds,
        posts: posts ?? this.posts,
        applicants: applicants ?? this.applicants,
      );
}

final stubProvider = StateNotifierProvider<StubStore, StubState>((_) => StubStore());

class StubStore extends StateNotifier<StubState> {
  StubStore()
      : super(const StubState(
          profile: Profile(),
          applications: [
            Application(id: 's1', title: '[Sample] Shop helper', pay: '₹100 / hour', area: 'Sample area', status: 'applied'),
            Application(id: 's2', title: '[Sample] Evening tutor', pay: '₹200 / hour', area: 'Sample area', status: 'shortlisted'),
          ],
          savedIds: {},
          posts: [
            Post(id: 'p1', title: '[Sample] Cafe helper, weekends', category: 'Cafe', pay: '₹120 / hour', area: 'Sample area', status: 'open', applicants: 3),
            Post(id: 'p2', title: '[Sample] Delivery helper, evenings', category: 'Delivery', pay: '₹150 / hour', area: 'Sample area', status: 'open', applicants: 1),
          ],
          applicants: [
            Applicant(id: 'a1', name: '[Sample] Worker A', area: 'Sample area', distanceKm: 0.8, rating: 4.6, availability: 'Weekends', status: 'applied'),
            Applicant(id: 'a2', name: '[Sample] Worker B', area: 'Sample area', distanceKm: 1.5, rating: 4.2, availability: 'Evenings', status: 'applied'),
            Applicant(id: 'a3', name: '[Sample] Worker C', area: 'Sample area', distanceKm: 2.4, rating: 4.9, availability: 'Weekends', status: 'shortlisted'),
          ],
        ));

  void saveProfile(Profile p) => state = state.copyWith(profile: p);
  void setRole(String role) => state = state.copyWith(profile: state.profile.copyWith(role: role));

  void toggleSaved(String jobId) {
    final next = {...state.savedIds};
    next.contains(jobId) ? next.remove(jobId) : next.add(jobId);
    state = state.copyWith(savedIds: next);
  }

  void apply({required String id, required String title, required String pay, required String area}) {
    if (state.applications.any((a) => a.id == id && a.status != 'withdrawn')) return;
    state = state.copyWith(applications: [
      Application(id: id, title: title, pay: pay, area: area, status: 'applied'),
      ...state.applications,
    ]);
  }

  void withdraw(String id) => state = state.copyWith(
      applications: [for (final a in state.applications) a.id == id ? a.withStatus('withdrawn') : a]);

  void addPost(Post post) => state = state.copyWith(posts: [post, ...state.posts]);

  void updatePost(String id, {String? title, String? status}) => state = state.copyWith(
      posts: [for (final p in state.posts) p.id == id ? p.copyWith(title: title, status: status) : p]);

  void setApplicantStatus(String id, String status) => state = state.copyWith(
      applicants: [for (final a in state.applicants) a.id == id ? a.withStatus(status) : a]);
}

/// Shared empty/error/loading presentation for stub and real screens.
class StateBlock extends StatelessWidget {
  const StateBlock({super.key, required this.icon, required this.title, required this.text, this.action, this.onAction});
  final IconData icon;
  final String title, text;
  final String? action;
  final VoidCallback? onAction;
  @override
  Widget build(BuildContext context) => ListView(padding: const EdgeInsets.all(24), children: [
        const SizedBox(height: 48),
        Icon(icon, size: 56),
        const SizedBox(height: 16),
        Text(title, style: Theme.of(context).textTheme.titleLarge, textAlign: TextAlign.center),
        const SizedBox(height: 8),
        Text(text, textAlign: TextAlign.center),
        if (action != null) ...[
          const SizedBox(height: 16),
          FilledButton(onPressed: onAction, child: Text(action!)),
        ],
      ]);
}
