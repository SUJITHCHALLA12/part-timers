import '../services/api_client.dart';
import 'job.dart';
import 'mock_data.dart';

const useMock = bool.fromEnvironment('USE_MOCK');

Future<List<Job>> fetchJobs() async {
  // API: GET /api/jobs (logged in) or GET /api/jobs/public (guest)
  final data = useMock
      ? mockJobs
      : await api.send('GET', await api.token == null ? '/api/jobs/public' : '/api/jobs');
  return (data as List).map((j) => Job.fromJson(j as Map<String, dynamic>)).toList();
}

// API: POST /api/jobs/:id/apply
Future<void> applyToJob(int id) => api.send('POST', '/api/jobs/$id/apply');

Future<List<Job>> fetchApplied() async {
  // API: GET /api/applied
  final data = useMock ? mockJobs : await api.send('GET', '/api/applied');
  return (data as List).map((j) => Job.fromJson(j as Map<String, dynamic>)).toList();
}

// API: GET /api/me, PUT /api/me, POST /api/jobs
Future<Map<String, dynamic>> fetchMe() async => useMock ? {'name': '[Sample] User', 'area': 'Sample area', 'phone': ''} : await api.send('GET', '/api/me') as Map<String, dynamic>;
Future<void> saveMe(String name, String area) async { if (!useMock) await api.send('PUT', '/api/me', {'name': name, 'area': area}); }
Future<void> postJob(Map<String, dynamic> job) async { if (!useMock) await api.send('POST', '/api/jobs', job); }
