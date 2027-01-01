import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';

/// Connects, referral and coins, on the v2 API:
///
///   GET   /api/v1/me/connects          balance, coins, referral, my connects
///   POST  /api/v1/me/referral/redeem   {code}
///   POST  /api/v1/me/coins/exchange    {coins}
///   POST  /api/v1/connects             {client_id, message?}
///   PATCH /api/v1/connects/:id         {status}
///   GET   /api/v1/clients              clients a worker can connect with
///
/// Request bodies above are the contract this slice sends (canonical
/// snake_case, no alias fields, so a strict schema cannot reject them).
/// Response parsing is deliberately tolerant — `data` wrapper or bare
/// body, snake_case or camelCase, nested counterpart objects — because
/// the exact response shape is owned by the API slice. Confirm the
/// request keys against that slice before merging; see the slice README.
///
/// Connects/coins are in-app credits only. Nothing here promises a
/// rupee value, a fee, or a payout.

Map<String, dynamic> referralRedeemBody(String code) =>
    {'code': code.trim().toUpperCase()};

Map<String, dynamic> coinsExchangeBody(int coins) => {'coins': coins};

Map<String, dynamic> coinPurchaseBody(String planId, String idempotencyKey) =>
    {'plan_id': planId, 'idempotency_key': idempotencyKey};

/// One server-priced coin plan from GET /me/coins/plans.
class CoinPlan {
  const CoinPlan({
    required this.id,
    required this.name,
    required this.totalCoins,
    required this.bonusCoins,
    required this.pricePaise,
    required this.connectsValue,
    required this.popular,
  });

  factory CoinPlan.fromJson(Map<dynamic, dynamic> json) => CoinPlan(
        id: _str(json['id']) ?? '',
        name: _str(json['name']) ?? 'Coins',
        totalCoins: _int(json['total_coins']) ?? 0,
        bonusCoins: _int(json['bonus_coins']) ?? 0,
        pricePaise: _int(json['price_paise']) ?? 0,
        connectsValue: _int(json['connects_value']) ?? 0,
        popular: json['popular'] == true,
      );

  final String id, name;
  final int totalCoins, bonusCoins, pricePaise, connectsValue;
  final bool popular;

  String get priceLabel {
    final rupees = pricePaise / 100;
    return rupees == rupees.roundToDouble()
        ? '₹${rupees.toInt()}'
        : '₹${rupees.toStringAsFixed(2)}';
  }
}

class CoinPlans {
  const CoinPlans({this.plans = const [], this.purchaseEnabled = false});
  final List<CoinPlan> plans;
  final bool purchaseEnabled;
}

CoinPlans parseCoinPlans(Object? body) {
  final map = _map(_unwrap(body)) ?? const {};
  return CoinPlans(
    plans: [
      for (final row in _rows(map['plans']))
        if (row is Map) CoinPlan.fromJson(row),
    ],
    purchaseEnabled: map['purchase_enabled'] == true,
  );
}

Map<String, dynamic> createConnectBody(String clientId, {String? message}) =>
    {
      'client_id': clientId,
      if (message != null && message.trim().isNotEmpty)
        'message': message.trim(),
    };

/// Statuses the client sends when responding to / withdrawing a connect.
Map<String, dynamic> connectStatusBody(String status) => {'status': status};

Object? _pick(Map<dynamic, dynamic> map, List<String> keys) {
  for (final key in keys) {
    if (map[key] != null) return map[key];
  }
  return null;
}

int? _int(Object? value) => switch (value) {
      num n => n.toInt(),
      String s => int.tryParse(s.trim()),
      Map m => _int(_pick(m, const ['balance', 'amount', 'count', 'value'])),
      _ => null,
    };

String? _str(Object? value) {
  final text = value?.toString().trim();
  return text == null || text.isEmpty || text == 'null' ? null : text;
}

Map<dynamic, dynamic>? _map(Object? value) => value is Map ? value : null;

List<dynamic> _rows(Object? value) => value is List ? value : const [];

/// Unwraps `{data: ...}` (the v2 convention) or returns the body itself.
Object? _unwrap(Object? body) =>
    body is Map && body.containsKey('data') ? body['data'] : body;

/// One connect between this user and a client (or a worker, when the
/// signed-in user is the client who received it).
class ConnectItem {
  const ConnectItem({
    required this.id,
    required this.status,
    this.counterpartId,
    this.counterpartName,
    this.area,
    this.message,
    this.incoming,
    this.createdAt,
  });

  factory ConnectItem.fromJson(Map<dynamic, dynamic> json) {
    final other = _map(_pick(json, const [
      'client',
      'employer',
      'worker',
      'recipient',
      'counterpart',
      'other_user',
      'user',
    ]));
    final direction = _str(_pick(json, const ['direction', 'kind']));
    return ConnectItem(
      id: '${_pick(json, const ['id', 'connect_id']) ?? ''}',
      status: _str(json['status']) ?? 'pending',
      counterpartId: _str(_pick(json, const [
            'client_id',
            'employer_id',
            'worker_id',
            'recipient_id',
            'counterpart_id',
            'other_user_id',
          ]) ??
          _pick(other ?? const {}, const ['id', 'client_id', 'user_id'])),
      counterpartName: _str(_pick(json, const [
            'client_name',
            'employer_name',
            'worker_name',
            'recipient_name',
            'counterpart_name',
            'display_name',
            'name',
          ]) ??
          _pick(other ?? const {},
              const ['display_name', 'name', 'public_name', 'business_name'])),
      area: _str(json['area'] ??
          _pick(other ?? const {}, const ['area', 'locality'])),
      message: _str(json['message'] ?? json['note']),
      incoming: switch (direction) {
        'incoming' || 'received' => true,
        'outgoing' || 'sent' => false,
        _ => json['is_incoming'] is bool
            ? json['is_incoming'] as bool
            : json['incoming'] is bool
                ? json['incoming'] as bool
                : null,
      },
      createdAt: DateTime.tryParse('${json['created_at'] ?? ''}')?.toLocal(),
    );
  }

  final String id, status;
  final String? counterpartId, counterpartName, area, message;

  /// True: sent to me, I respond. False: I sent it, I can cancel.
  /// Null: API did not say; the UI offers respond + cancel and lets the
  /// server refuse whichever does not apply.
  final bool? incoming;
  final DateTime? createdAt;

  String get displayName => counterpartName ?? 'Part-Timers member';

  String get statusLabel => switch (status) {
        'pending' || 'requested' || 'sent' => 'Pending',
        'accepted' || 'connected' || 'active' => 'Connected',
        'declined' || 'rejected' => 'Declined',
        'cancelled' || 'canceled' || 'withdrawn' => 'Cancelled',
        'expired' => 'Expired',
        _ => status,
      };

  bool get isPending =>
      status == 'pending' || status == 'requested' || status == 'sent';
  bool get isConnected =>
      status == 'accepted' || status == 'connected' || status == 'active';

  /// Still occupies the pair: a second connect to the same client is
  /// not offered while one is pending or connected.
  bool get isLive => isPending || isConnected;
}

/// Everything GET /me/connects drives on the screen, in one value.
class ConnectsSummary {
  const ConnectsSummary({
    this.connectsBalance,
    this.coinsBalance,
    this.referralCode,
    this.referralsCount,
    this.coinsPerConnect,
    this.connects = const [],
  });

  final int? connectsBalance, coinsBalance, referralsCount, coinsPerConnect;
  final String? referralCode;
  final List<ConnectItem> connects;

  int get pendingCount => connects.where((c) => c.isPending).length;
  int get connectedCount => connects.where((c) => c.isConnected).length;

  ConnectItem? liveConnectFor(String clientId) {
    for (final connect in connects) {
      if (connect.isLive && connect.counterpartId == clientId) return connect;
    }
    return null;
  }
}

ConnectsSummary parseConnectsSummary(Object? body) {
  final data = _unwrap(body);
  if (data is List) {
    // Bare list of connects, no balances.
    return ConnectsSummary(connects: [
      for (final row in data)
        if (row is Map) ConnectItem.fromJson(row),
    ]);
  }
  final map = _map(data) ?? const {};
  final referral = _map(map['referral']) ?? const {};
  final rows = _rows(_pick(map, const [
    'connects',
    'items',
    'requests',
    'connections',
    'history',
  ]));
  return ConnectsSummary(
    connectsBalance: _int(_pick(map, const [
      'connects_balance',
      'connect_balance',
      'balance',
      'available_connects',
      'connects_available',
    ])),
    coinsBalance: _int(_pick(map, const [
      'coins_balance',
      'coin_balance',
      'coins',
      'available_coins',
    ])),
    referralCode: _str(_pick(map, const [
          'referral_code',
          'my_referral_code',
          'invite_code',
          'code',
        ]) ??
        _pick(referral, const ['code', 'referral_code', 'invite_code'])),
    referralsCount: _int(_pick(map, const [
          'referrals_count',
          'referral_count',
          'referred_count',
        ]) ??
        _pick(referral, const ['count', 'referrals_count', 'referred'])),
    coinsPerConnect: _int(_pick(map, const [
      'coins_per_connect',
      'exchange_rate',
      'coins_for_one_connect',
    ])),
    connects: [
      for (final row in rows)
        if (row is Map) ConnectItem.fromJson(row),
    ],
  );
}

/// One client from GET /clients: public name and area only, never a
/// phone number (same privacy rule as job posts).
class ClientListing {
  const ClientListing({
    required this.id,
    required this.name,
    this.area,
    this.type,
    this.category,
    this.openJobs,
    this.rating,
  });

  factory ClientListing.fromJson(Map<dynamic, dynamic> json) => ClientListing(
        id: '${_pick(json, const ['id', 'client_id', 'user_id', 'employer_id']) ?? ''}',
        name: _str(_pick(json, const [
              'display_name',
              'name',
              'public_name',
              'business_name',
              'client_name',
              'employer_name',
            ])) ??
            'Client',
        area: _str(_pick(json, const ['area', 'locality', 'location'])),
        type: _str(_pick(json, const ['client_type', 'employer_type', 'type'])),
        category: _str(json['category']),
        openJobs: _int(_pick(json, const [
          'open_jobs_count',
          'open_jobs',
          'jobs_count',
          'active_jobs',
        ])),
        rating: switch (_pick(json, const ['rating', 'average_rating'])) {
          num n => n.toDouble(),
          String s => double.tryParse(s),
          _ => null,
        },
      );

  final String id, name;
  final String? area, type, category;
  final int? openJobs;
  final double? rating;

  String get typeLabel => switch (type) {
        'individual' => 'Individual',
        'business' => 'Business',
        'event' => 'Event organiser',
        null => '',
        _ => type!,
      };

  String get subtitle => [
        if (typeLabel.isNotEmpty) typeLabel,
        if (area != null) area!,
        if (category != null) category!,
        if (openJobs != null)
          openJobs == 1 ? '1 open job' : '$openJobs open jobs',
        if (rating != null) '★ ${rating!.toStringAsFixed(1)}',
      ].join(' · ');
}

List<ClientListing> parseClients(Object? body) {
  final data = _unwrap(body);
  final rows = data is List
      ? data
      : _rows(_pick(_map(data) ?? const {},
          const ['clients', 'items', 'results', 'employers']));
  return [
    for (final row in rows)
      if (row is Map)
        if (ClientListing.fromJson(row).id.isNotEmpty)
          ClientListing.fromJson(row),
  ];
}

/// Null while signed out: the screen shows its sign-in state instead of
/// calling an endpoint that would refuse (same pattern as employer jobs).
final myConnectsProvider =
    FutureProvider.autoDispose<ConnectsSummary?>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return null;
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/me/connects');
  return parseConnectsSummary(response.data);
});

final coinPlansProvider = FutureProvider.autoDispose<CoinPlans>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return const CoinPlans();
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/me/coins/plans');
  return parseCoinPlans(response.data);
});

final clientsProvider =
    FutureProvider.autoDispose<List<ClientListing>>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return const [];
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/clients');
  return parseClients(response.data);
});

void _refresh(WidgetRef ref) {
  ref.invalidate(myConnectsProvider);
  ref.invalidate(clientsProvider);
}

Future<void> redeemReferralCode(WidgetRef ref, String code) async {
  await ref.read(sessionProvider.notifier).postAuthed(
        '/api/v1/me/referral/redeem',
        data: referralRedeemBody(code),
      );
  _refresh(ref);
}

/// Exchanges [coins] coins for connects at the server's rate.
Future<void> exchangeCoins(WidgetRef ref, int coins) async {
  await ref.read(sessionProvider.notifier).postAuthed(
        '/api/v1/me/coins/exchange',
        data: coinsExchangeBody(coins),
      );
  _refresh(ref);
}

/// Starts a coin purchase: creates a pending order only. Coins are
/// credited by the server after the provider confirms payment; when
/// purchases are not set up the API refuses (503) and nothing is
/// credited or charged.
Future<void> purchaseCoins(WidgetRef ref, String planId) async {
  final key =
      'mobile-${DateTime.now().microsecondsSinceEpoch}-$planId';
  await ref.read(sessionProvider.notifier).postAuthed(
        '/api/v1/me/coins/purchase',
        data: coinPurchaseBody(planId, key),
      );
  _refresh(ref);
}

Future<void> createConnect(WidgetRef ref, String clientId,
    {String? message}) async {
  await ref.read(sessionProvider.notifier).postAuthed(
        '/api/v1/connects',
        data: createConnectBody(clientId, message: message),
      );
  _refresh(ref);
}

/// [status]: `accepted` / `declined` when responding to an incoming
/// connect, `cancelled` when withdrawing one I sent.
Future<void> updateConnectStatus(
    WidgetRef ref, String connectId, String status) async {
  await ref.read(sessionProvider.notifier).patchAuthed(
        '/api/v1/connects/$connectId',
        data: connectStatusBody(status),
      );
  _refresh(ref);
}
