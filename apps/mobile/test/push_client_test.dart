import 'package:flutter_test/flutter_test.dart';
import 'package:part_timers_mobile/services/push_client.dart';

void main() {
  group('push deep links', () {
    test('employer-side types land on applicants', () {
      for (final type in [
        'application_received',
        'application_withdrawn',
        'offer_accepted',
        'offer_declined',
      ]) {
        expect(PushClient.routeForData({'type': type}), '/applicants');
      }
    });

    test('worker-side types land on applications', () {
      for (final type in [
        'application_shortlisted',
        'offer_received',
        'application_rejected',
      ]) {
        expect(PushClient.routeForData({'type': type}), '/applications');
      }
    });

    test('messages and unknown types land on notifications', () {
      expect(PushClient.routeForData({'type': 'message_received'}),
          '/notifications');
      expect(PushClient.routeForData({'type': 'something_new'}),
          '/notifications');
      expect(PushClient.routeForData(const {}), '/notifications');
    });
  });
}
