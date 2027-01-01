import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:passkeys/authenticator.dart';
import 'package:passkeys/types.dart';
import 'package:url_launcher/url_launcher.dart';
import '../auth/session.dart';

/// Maps the server's WebAuthn creation options (SimpleWebAuthn JSON)
/// to the platform ceremony request. Pure, so it is unit-testable.
RegisterRequestType registerRequestFromOptions(Map options) {
  final rp = options['rp'] as Map;
  final user = options['user'] as Map;
  final selection = options['authenticatorSelection'] as Map?;
  List<CredentialType> credentials(Object? raw) => [
        for (final c in (raw as List? ?? []))
          CredentialType(
            type: (c as Map)['type'] as String? ?? 'public-key',
            id: c['id'] as String,
            transports: [
              for (final t in (c['transports'] as List? ?? [])) '$t'
            ],
          ),
      ];
  return RegisterRequestType(
    challenge: options['challenge'] as String,
    relyingParty: RelyingPartyType(
      name: rp['name'] as String? ?? 'Part-Timers',
      id: rp['id'] as String,
    ),
    user: UserType(
      displayName: user['displayName'] as String? ?? 'Part-Timers user',
      name: user['name'] as String? ?? 'Part-Timers user',
      id: user['id'] as String,
    ),
    authSelectionType: AuthenticatorSelectionType(
      authenticatorAttachment:
          selection?['authenticatorAttachment'] as String? ?? 'platform',
      requireResidentKey: selection?['requireResidentKey'] as bool? ?? false,
      residentKey: selection?['residentKey'] as String? ?? 'preferred',
      userVerification:
          selection?['userVerification'] as String? ?? 'required',
    ),
    excludeCredentials: credentials(options['excludeCredentials']),
    timeout: (options['timeout'] as num?)?.toInt(),
    attestation: options['attestation'] as String?,
    pubKeyCredParams: [
      for (final p in (options['pubKeyCredParams'] as List? ?? []))
        PubKeyCredParamType(
          type: (p as Map)['type'] as String? ?? 'public-key',
          alg: (p['alg'] as num).toInt(),
        ),
    ],
  );
}

/// Maps the server's WebAuthn request options to the platform
/// ceremony request. Empty allowCredentials = discoverable passkeys.
AuthenticateRequestType authenticateRequestFromOptions(Map options) {
  return AuthenticateRequestType(
    relyingPartyId: options['rpId'] as String,
    challenge: options['challenge'] as String,
    timeout: (options['timeout'] as num?)?.toInt(),
    userVerification: options['userVerification'] as String? ?? 'required',
    allowCredentials: [
      for (final c in (options['allowCredentials'] as List? ?? []))
        CredentialType(
          type: (c as Map)['type'] as String? ?? 'public-key',
          id: c['id'] as String,
          transports: [for (final t in (c['transports'] as List? ?? [])) '$t'],
        ),
    ],
    mediation: MediationType.Optional,
    preferImmediatelyAvailableCredentials: false,
  );
}

/// Friendly text for a cancelled / unavailable device ceremony.
/// The server error (503 until owner env is set) wins when present.
String passkeyErrorText(Object e) {
  // API/network failures keep their own message; only device-ceremony
  // exceptions (not Dio) get passkey-specific text. Without this, an
  // OTP or TOTP network error was misreported as a passkey failure.
  if (e is DioException) return errorText(e);
  final text = '$e'.toLowerCase();
  if (text.contains('cancel')) {
    return 'The passkey prompt was cancelled. Try again, or sign in with WhatsApp OTP.';
  }
  if (text.contains('notsupported') ||
      text.contains('not supported') ||
      text.contains('no credential') ||
      text.contains('nocredential')) {
    return 'No passkey is available on this device yet. Sign in with WhatsApp OTP, then add a passkey in Sign-in security.';
  }
  if (text.contains('syncaccount') || text.contains('google account')) {
    return 'Sign in to a Google account on this device and set a screen lock, then try again.';
  }
  return 'Passkey failed on this device. Check your screen lock is set, or use WhatsApp OTP.';
}

/// Enrols a passkey for the signed-in user (screen lock / biometric).
Future<void> enrolPasskey(WidgetRef ref, String? name) async {
  final session = ref.read(sessionProvider.notifier);
  final body = await session.passkeyRegisterOptions();
  final response = await PasskeyAuthenticator()
      .register(registerRequestFromOptions(body['options'] as Map));
  await session.passkeyRegisterVerify(
      body['challenge_id'] as String, response.toJson(), name);
}

/// Discoverable passkey sign-in. Returns an mfa_token when two-step
/// is on, null once fully signed in.
Future<String?> signInWithPasskey(WidgetRef ref) async {
  final session = ref.read(sessionProvider.notifier);
  final body = await session.passkeyLoginOptions();
  final response = await PasskeyAuthenticator()
      .authenticate(authenticateRequestFromOptions(body['options'] as Map));
  return session.passkeyLoginVerify(
      body['challenge_id'] as String, response.toJson());
}

/// Sign-in security: passkeys + authenticator two-step, web parity.
class SecurityScreen extends ConsumerStatefulWidget {
  const SecurityScreen({super.key});
  @override
  ConsumerState<SecurityScreen> createState() => _State();
}

class _State extends ConsumerState<SecurityScreen> {
  bool loading = true;
  bool loaded = false;
  List? passkeys; // null = not loaded; see passkeysUnavailable for 503
  bool passkeysUnavailable = false;
  Map? totp;
  bool totpUnavailable = false;
  String? error;
  String? notice;
  String busy = '';
  Map? setup;
  List? recoveryCodes;
  final name = TextEditingController();
  final code = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    name.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    // Refresh silently once loaded so one-time state (recovery codes)
    // and notices stay on screen instead of flashing the loader.
    if (!loaded) setState(() => loading = true);
    final session = ref.read(sessionProvider.notifier);
    // Each fails closed independently (503) until the owner sets the
    // server env; a 503 means "not switched on yet", anything else is
    // a load error and must not be reported as switched off.
    String? loadError;
    try {
      passkeys = await session.fetchPasskeys();
      passkeysUnavailable = false;
    } catch (e) {
      passkeys = null;
      passkeysUnavailable =
          e is DioException && e.response?.statusCode == 503;
      if (!passkeysUnavailable) loadError = errorText(e);
    }
    try {
      totp = await session.totpStatus();
      totpUnavailable = false;
    } catch (e) {
      totp = null;
      totpUnavailable = e is DioException && e.response?.statusCode == 503;
      if (!totpUnavailable) loadError ??= errorText(e);
    }
    if (mounted) {
      setState(() {
        loading = false;
        loaded = true;
        if (loadError != null) error = loadError;
      });
    }
  }

  Future<void> _run(String key, Future<void> Function() action) async {
    setState(() {
      busy = key;
      error = null;
      notice = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => error = passkeyErrorText(e));
    }
    if (mounted) setState(() => busy = '');
  }

  Future<void> _copy(String text, String label) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (mounted) setState(() => notice = '$label copied.');
  }

  String _when(Object? iso) {
    final date = DateTime.tryParse('${iso ?? ''}');
    if (date == null) return 'never';
    return '${date.day}/${date.month}/${date.year}';
  }

  @override
  Widget build(BuildContext context) {
    final signedIn = ref.watch(sessionProvider).valueOrNull != null;
    return Scaffold(
      appBar: AppBar(title: const Text('Sign-in security')),
      body: ListView(padding: const EdgeInsets.all(16), children: [
        if (!signedIn)
          const Card(
            child: ListTile(
              leading: Icon(Icons.lock_outline),
              title: Text('Sign in first'),
              subtitle: Text(
                  'Passkeys and two-step settings belong to your account.'),
            ),
          )
        else if (loading) ...const [
          LinearProgressIndicator(),
          SizedBox(height: 12),
          Text('Loading your sign-in security. '
              'This can take a while on slow networks.'),
        ] else ...[
          if (error != null)
            Card(
              child: ListTile(
                leading: const Icon(Icons.error_outline),
                title: Text(error!),
                trailing: TextButton(
                    onPressed: _load, child: const Text('Retry')),
              ),
            ),
          if (notice != null)
            Card(child: ListTile(title: Text(notice!))),
          _passkeysCard(),
          const SizedBox(height: 16),
          _totpCard(),
          const SizedBox(height: 16),
          const Card(
            child: ListTile(
              title: Text('Lost your device?'),
              subtitle: Text(
                  'Sign in with WhatsApp OTP on a new device, remove the '
                  'old passkey here, then add a new one. If two-step is '
                  'on, use a recovery code after the OTP — OTP alone '
                  'does not bypass it.'),
            ),
          ),
        ],
      ]),
    );
  }

  Widget _passkeysCard() {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Passkeys', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          const Text('Sign in with your screen lock or fingerprint '
              'instead of an OTP. WhatsApp OTP stays available for recovery.'),
          const SizedBox(height: 12),
          if (passkeys == null)
            passkeysUnavailable
                ? const Text('Passkey sign-in is not switched on yet. '
                    'WhatsApp OTP still works.')
                : Row(children: [
                    const Expanded(
                        child: Text('Could not load your passkeys.')),
                    TextButton(
                        onPressed: _load, child: const Text('Retry')),
                  ])
          else if (passkeys!.isEmpty)
            const Text('No passkeys yet. Add one on this device '
                'to sign in faster.')
          else
            for (final raw in passkeys!)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.key_outlined),
                title: Text('${(raw as Map)['name'] ?? 'Passkey'}'
                    '${raw['backed_up'] == true ? ' · synced' : ''}'),
                subtitle: Text('Added ${_when(raw['created_at'])} · '
                    'last used ${_when(raw['last_used_at'])}'),
                trailing: TextButton(
                  onPressed: busy.isNotEmpty
                      ? null
                      : () => _removePasskey(raw),
                  child: Text(busy == raw['id'] ? 'Removing…' : 'Remove'),
                ),
              ),
          const SizedBox(height: 12),
          TextField(
            controller: name,
            maxLength: 80,
            decoration: const InputDecoration(
              labelText: 'Name this device (optional)',
              hintText: 'My phone',
            ),
          ),
          FilledButton(
            onPressed: busy.isNotEmpty || passkeys == null
                ? null
                : () => _run('add', () async {
                      await enrolPasskey(
                          ref, name.text.trim().isEmpty ? null : name.text.trim());
                      name.clear();
                      notice = 'Passkey added. Next time, sign in with '
                          'your screen lock or fingerprint — no OTP needed.';
                      await _load();
                    }),
            style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52)),
            child: Text(busy == 'add'
                ? 'Waiting for your device…'
                : 'Add a passkey on this device'),
          ),
          if (busy == 'add') ...const [
            SizedBox(height: 12),
            LinearProgressIndicator(),
            SizedBox(height: 8),
            Text('Confirm with your screen lock or fingerprint.'),
          ],
        ]),
      ),
    );
  }

  Future<void> _removePasskey(Map passkey) async {
    final label = passkey['name'] ?? 'this passkey';
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Remove $label?'),
        content: const Text(
            'That device will need WhatsApp OTP to sign in again.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(context, false),
              child: const Text('Keep')),
          FilledButton(
              onPressed: () => Navigator.pop(context, true),
              child: const Text('Remove')),
        ],
      ),
    );
    if (confirmed != true) return;
    await _run('${passkey['id']}', () async {
      await ref
          .read(sessionProvider.notifier)
          .deletePasskey('${passkey['id']}');
      notice = 'Passkey removed.';
      await _load();
    });
  }

  Widget _totpCard() {
    final enabled = totp?['enabled'] == true;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Authenticator two-step',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          const Text('After OTP or passkey sign-in, enter a code from '
              'your authenticator app. OTP alone cannot bypass this step.'),
          const SizedBox(height: 12),
          if (recoveryCodes != null) ...[
            Text('Save your recovery codes',
                style: Theme.of(context).textTheme.titleSmall),
            const Text('Shown once. Each code works once if you lose '
                'your authenticator. Keep them somewhere safe.'),
            const SizedBox(height: 8),
            SelectableText(recoveryCodes!.join('\n')),
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [
              OutlinedButton(
                onPressed: () =>
                    _copy(recoveryCodes!.join('\n'), 'Recovery codes'),
                child: const Text('Copy recovery codes'),
              ),
              TextButton(
                onPressed: () => setState(() => recoveryCodes = null),
                child: const Text('I have saved them'),
              ),
            ]),
            const SizedBox(height: 12),
          ],
          if (totp == null)
            totpUnavailable
                ? const Text('Authenticator two-step is not switched on yet.')
                : Row(children: [
                    const Expanded(
                        child: Text('Could not load two-step settings.')),
                    TextButton(
                        onPressed: _load, child: const Text('Retry')),
                  ])
          else if (enabled) ...[
            Text('Two-step is on. '
                '${totp!['recovery_codes_remaining']} recovery codes left.'),
            const SizedBox(height: 12),
            TextField(
              controller: code,
              autofillHints: const [AutofillHints.oneTimeCode],
              decoration: const InputDecoration(
                labelText:
                    'Current authenticator or recovery code to turn it off',
              ),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: busy.isNotEmpty || code.text.trim().length < 6
                  ? null
                  : () => _run('totp', () async {
                        await ref
                            .read(sessionProvider.notifier)
                            .totpDisable(code.text.trim());
                        code.clear();
                        notice = 'Authenticator two-step is off.';
                        await _load();
                      }),
              child: Text(busy == 'totp' ? 'Checking…' : 'Turn off two-step'),
            ),
          ] else if (setup != null) ...[
            const Text('1. Open your authenticator app and add an account.\n'
                '2. Open the setup link, or type the secret once.\n'
                '3. Enter the 6-digit code it shows to confirm.'),
            const SizedBox(height: 8),
            SelectableText('Secret: ${setup!['secret']}'),
            Wrap(spacing: 8, children: [
              OutlinedButton(
                onPressed: () => _copy('${setup!['secret']}', 'Secret'),
                child: const Text('Copy secret'),
              ),
              OutlinedButton(
                onPressed: () =>
                    launchUrl(Uri.parse('${setup!['otpauth_uri']}')),
                child: const Text('Open in authenticator app'),
              ),
            ]),
            const SizedBox(height: 12),
            TextField(
              controller: code,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [
                FilteringTextInputFormatter.digitsOnly,
                LengthLimitingTextInputFormatter(6),
              ],
              decoration:
                  const InputDecoration(labelText: 'Authenticator code'),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: busy.isNotEmpty || code.text.length != 6
                  ? null
                  : () => _run('totp', () async {
                        recoveryCodes = await ref
                            .read(sessionProvider.notifier)
                            .totpConfirm(code.text);
                        setup = null;
                        code.clear();
                        notice = 'Authenticator two-step is on.';
                        await _load();
                      }),
              style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52)),
              child:
                  Text(busy == 'totp' ? 'Checking…' : 'Confirm and turn on'),
            ),
            TextButton(
              onPressed: busy.isNotEmpty
                  ? null
                  : () => setState(() {
                        setup = null;
                        code.clear();
                      }),
              child: const Text('Cancel setup'),
            ),
          ] else
            FilledButton(
              onPressed: busy.isNotEmpty
                  ? null
                  : () => _run('totp', () async {
                        setup = await ref
                            .read(sessionProvider.notifier)
                            .totpSetup();
                        recoveryCodes = null;
                      }),
              style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(52)),
              child: Text(busy == 'totp'
                  ? 'Starting…'
                  : 'Set up authenticator two-step'),
            ),
        ]),
      ),
    );
  }
}
