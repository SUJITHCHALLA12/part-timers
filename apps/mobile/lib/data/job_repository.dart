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
