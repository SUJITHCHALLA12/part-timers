import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Selected bottom tab, shared so other screens (e.g. empty-state
/// "Browse jobs") can switch tabs instead of resetting the route.
final shellTabProvider = StateProvider<int>((_) => 0);
