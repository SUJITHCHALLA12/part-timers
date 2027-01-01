import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import '../lib/features/account/security.dart';

void main() {
  test('register options map to the platform ceremony request', () {
    final request = registerRequestFromOptions({
      'challenge': 'Y2hhbGxlbmdl',
      'rp': {'name': 'Part-Timers', 'id': 'part-timers.vercel.app'},
      'user': {
        'id': 'dXNlci0x',
        'name': 'Part-Timers user',
        'displayName': 'Part-Timers user',
      },
      'pubKeyCredParams': [
        {'type': 'public-key', 'alg': -7},
        {'type': 'public-key', 'alg': -257},
      ],
      'timeout': 60000,
      'attestation': 'none',
      'excludeCredentials': [
        {'id': 'Y3JlZA', 'type': 'public-key', 'transports': ['internal']},
      ],
      'authenticatorSelection': {
        'residentKey': 'preferred',
        'userVerification': 'required',
      },
    });
    expect(request.challenge, 'Y2hhbGxlbmdl');
    expect(request.relyingParty.id, 'part-timers.vercel.app');
    expect(request.user.id, 'dXNlci0x');
    expect(request.pubKeyCredParams?.map((p) => p.alg), [-7, -257]);
    expect(request.excludeCredentials.single.id, 'Y3JlZA');
    expect(request.authSelectionType?.userVerification, 'required');
  });

  test('login options are discoverable with user verification', () {
    final request = authenticateRequestFromOptions({
      'challenge': 'Y2hhbGxlbmdl',
      'rpId': 'part-timers.vercel.app',
      'allowCredentials': [],
      'userVerification': 'required',
      'timeout': 60000,
    });
    expect(request.relyingPartyId, 'part-timers.vercel.app');
    expect(request.allowCredentials, isEmpty);
    expect(request.userVerification, 'required');
  });

  test('network errors are not misreported as passkey failures', () {
    final e = DioException(requestOptions: RequestOptions(path: '/x'));
    expect(passkeyErrorText(e), contains('No connection'));
  });

  test('server errors keep the server message', () {
    final options = RequestOptions(path: '/x');
    final e = DioException(
      requestOptions: options,
      response: Response(
        requestOptions: options,
        statusCode: 503,
        data: {
          'error': {'message': 'Passkey sign-in is temporarily unavailable'}
        },
      ),
    );
    expect(passkeyErrorText(e),
        'Passkey sign-in is temporarily unavailable');
  });

  test('cancelled ceremony points back to OTP', () {
    expect(passkeyErrorText(Exception('user cancelled')),
        contains('cancelled'));
  });
}
