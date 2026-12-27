
import 'package:flutter/services.dart';
/// Android VPN detection via platform channel. Native side (Kotlin, in
/// MainActivity once android/ is in repo): ConnectivityManager active network
/// has TRANSPORT_VPN -> true. See docs/vpn-blocker.md for snippet.
/// Returns false when channel absent (fail open, never hard-block browsing).
class VpnCheck {
  static const _ch = MethodChannel('part_timers/vpn');
  static Future<bool> vpnTransportActive() async {
    try { return await _ch.invokeMethod<bool>('vpnTransportActive') ?? false; }
    on MissingPluginException { return false; }
    on PlatformException { return false; }
  }
  /// Signals to POST to /api/v1/location/check before post/apply/nearby.
  static Future<Map<String, Object?>> signals() async => {
        'vpn_transport': await vpnTransportActive(),
        'timezone': DateTime.now().timeZoneName,
      };
}
