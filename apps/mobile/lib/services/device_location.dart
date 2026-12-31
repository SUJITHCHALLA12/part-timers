import 'package:geolocator/geolocator.dart';

/// Consent-first device location for the location toggle switches.
/// Called only when the user turns a switch on. Returns coarse
/// coordinates (~110 m) or an error message; exact position never
/// leaves the device.
Future<({double lat, double lng})?> coarseDeviceLocation(
    void Function(String message) onError) async {
  if (!await Geolocator.isLocationServiceEnabled()) {
    onError('Location is off on this phone. Turn it on, or type the area instead.');
    return null;
  }
  var permission = await Geolocator.checkPermission();
  if (permission == LocationPermission.denied) {
    permission = await Geolocator.requestPermission();
  }
  if (permission == LocationPermission.denied ||
      permission == LocationPermission.deniedForever) {
    onError('Location permission denied. Type the area instead.');
    return null;
  }
  try {
    final p = await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
            accuracy: LocationAccuracy.low,
            timeLimit: Duration(seconds: 10)));
    double coarse(double v) => (v * 1000).round() / 1000;
    return (lat: coarse(p.latitude), lng: coarse(p.longitude));
  } catch (_) {
    onError('Could not get location. Type the area instead.');
    return null;
  }
}
