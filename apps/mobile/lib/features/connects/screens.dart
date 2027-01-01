import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../stub/stub_data.dart' show StateBlock;
import 'data.dart';

/// Connects, referral and coins in one place, for workers and clients:
/// balances, my referral code, redeeming a friend's code, exchanging
/// coins for connects, my connects (respond / cancel), and clients to
/// connect with. Wired to the endpoints in data.dart; balances and
/// rates are whatever the server returns — no rupee value is promised.
class ConnectsScreen extends ConsumerWidget {
  const ConnectsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final summary = ref.watch(myConnectsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Connects & coins')),
      body: session.isLoading && session.valueOrNull == null
          ? const Center(child: CircularProgressIndicator())
          : session.valueOrNull == null
              ? StateBlock(
                  icon: Icons.lock_outline,
                  title: 'Sign in for connects & coins',
                  text: 'Your connects, coins and referral code are '
                      'kept on your account.',
                  action: 'Sign in',
                  onAction: () => context.push('/login'),
                )
              : RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(clientsProvider);
                    ref.invalidate(myConnectsProvider);
                    await ref.read(myConnectsProvider.future);
                  },
                  child: summary.when(
                    loading: () => ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: const [
                        Center(child: CircularProgressIndicator()),
                        SizedBox(height: 8),
                        Text('Loading your connects. This can take a '
                            'while on slow networks.'),
                      ],
                    ),
                    error: (error, _) => StateBlock(
                      icon: Icons.cloud_off_outlined,
                      title: 'Could not load connects',
                      text: errorText(error),
                      action: 'Try again',
                      onAction: () => ref.invalidate(myConnectsProvider),
                    ),
                    data: (data) => ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: [
                        _Balances(summary: data),
                        const SizedBox(height: 8),
                        _ReferralCard(summary: data),
                        _ExchangeCard(summary: data),
                        const _CoinPlansCard(),
                        const _SectionTitle('My connects'),
                        if (data == null || data.connects.isEmpty)
                          const Card(
                            child: ListTile(
                              leading: Icon(Icons.handshake_outlined),
                              title: Text('No connects yet'),
                              subtitle: Text(
                                  'Connect with a client below, or share '
                                  'your referral code to earn coins.'),
                            ),
                          )
                        else
                          for (final connect in data.connects)
                            _ConnectTile(connect: connect),
                        const _SectionTitle('Clients near you'),
                        const ClientsList(),
                        const SizedBox(height: 8),
                        const Text(
                          'Phone numbers and exact addresses are never '
                          'shown here. They are shared only after a hire '
                          'is confirmed.',
                        ),
                      ],
                    ),
                  ),
                ),
    );
  }
}

/// Clients only (route /clients): the same list, without balances.
class ClientsScreen extends ConsumerWidget {
  const ClientsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Clients')),
      body: session.isLoading && session.valueOrNull == null
          ? const Center(child: CircularProgressIndicator())
          : session.valueOrNull == null
              ? StateBlock(
                  icon: Icons.lock_outline,
                  title: 'Sign in to see clients',
                  text: 'Clients who hire part-time help near you will '
                      'appear here.',
                  action: 'Sign in',
                  onAction: () => context.push('/login'),
                )
              : RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(myConnectsProvider);
                    ref.invalidate(clientsProvider);
                    await ref.read(clientsProvider.future);
                  },
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: const EdgeInsets.all(16),
                    children: const [
                      Text('Send a connect to introduce yourself. The '
                          'client can accept or decline — no phone '
                          'number is shared by connecting.'),
                      SizedBox(height: 12),
                      ClientsList(),
                    ],
                  ),
                ),
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.text);
  final String text;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 16, bottom: 8),
        child: Text(text, style: Theme.of(context).textTheme.titleLarge),
      );
}

class _Balances extends StatelessWidget {
  const _Balances({required this.summary});
  final ConnectsSummary? summary;

  @override
  Widget build(BuildContext context) {
    final connects = summary?.connectsBalance;
    final coins = summary?.coinsBalance;
    return Row(children: [
      Expanded(
        child: Card(
          child: ListTile(
            leading: const Icon(Icons.handshake_outlined),
            title: Text(connects == null ? '—' : '$connects',
                style: Theme.of(context).textTheme.headlineSmall),
            subtitle: const Text('Connects'),
          ),
        ),
      ),
      const SizedBox(width: 12),
      Expanded(
        child: Card(
          child: ListTile(
            leading: const Icon(Icons.toll_outlined),
            title: Text(coins == null ? '—' : '$coins',
                style: Theme.of(context).textTheme.headlineSmall),
            subtitle: const Text('Coins'),
          ),
        ),
      ),
    ]);
  }
}

class _ReferralCard extends ConsumerStatefulWidget {
  const _ReferralCard({required this.summary});
  final ConnectsSummary? summary;
  @override
  ConsumerState<_ReferralCard> createState() => _ReferralCardState();
}

class _ReferralCardState extends ConsumerState<_ReferralCard> {
  final _code = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  void _snack(String message) {
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Future<void> _redeem() async {
    final code = _code.text.trim();
    if (code.length < 4) {
      _snack('Enter the referral code you were given.');
      return;
    }
    setState(() => _busy = true);
    try {
      await redeemReferralCode(ref, code);
      _code.clear();
      _snack('Referral code redeemed.');
    } catch (error) {
      _snack(errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final mine = widget.summary?.referralCode;
    final referred = widget.summary?.referralsCount;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Refer & earn coins',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          if (mine != null) ...[
            Row(children: [
              Expanded(
                child: Text(mine,
                    style: Theme.of(context)
                        .textTheme
                        .titleLarge
                        ?.copyWith(letterSpacing: 2)),
              ),
              IconButton(
                tooltip: 'Copy my referral code',
                icon: const Icon(Icons.copy_outlined),
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: mine));
                  _snack('Referral code copied. Share it with friends.');
                },
              ),
            ]),
            Text(referred == null
                ? 'Share your code. When a friend joins with it, you '
                    'earn coins.'
                : referred == 1
                    ? '1 friend has joined with your code.'
                    : '$referred friends have joined with your code.'),
            const SizedBox(height: 16),
          ],
          TextField(
            controller: _code,
            autocorrect: false,
            textCapitalization: TextCapitalization.characters,
            decoration: const InputDecoration(
              labelText: "Friend's referral code",
              hintText: 'e.g. AB12CD',
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _redeem,
            child: Text(_busy ? 'Redeeming...' : 'Redeem code'),
          ),
        ]),
      ),
    );
  }
}

class _ExchangeCard extends ConsumerStatefulWidget {
  const _ExchangeCard({required this.summary});
  final ConnectsSummary? summary;
  @override
  ConsumerState<_ExchangeCard> createState() => _ExchangeCardState();
}

class _ExchangeCardState extends ConsumerState<_ExchangeCard> {
  final _coins = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _coins.dispose();
    super.dispose();
  }

  void _snack(String message) {
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Future<void> _exchange() async {
    final coins = int.tryParse(_coins.text.trim());
    final balance = widget.summary?.coinsBalance;
    if (coins == null || coins <= 0) {
      _snack('Enter how many coins to exchange.');
      return;
    }
    if (balance != null && coins > balance) {
      _snack('You have $balance coins. Enter $balance or fewer.');
      return;
    }
    final rate = widget.summary?.coinsPerConnect;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Exchange coins?'),
        content: Text(rate == null
            ? 'Exchange $coins coins for connects at the current rate? '
                'This cannot be undone.'
            : 'Exchange $coins coins for connects '
                '($rate coins = 1 connect)? This cannot be undone.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Exchange'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busy = true);
    try {
      await exchangeCoins(ref, coins);
      _coins.clear();
      _snack('Coins exchanged for connects.');
    } catch (error) {
      _snack(errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final rate = widget.summary?.coinsPerConnect;
    final balance = widget.summary?.coinsBalance;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Exchange coins for connects',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          Text(rate == null
              ? 'Turn coins you earned into connects.'
              : '$rate coins = 1 connect.'),
          const SizedBox(height: 12),
          TextField(
            controller: _coins,
            keyboardType: TextInputType.number,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            decoration: InputDecoration(
              labelText: 'Coins to exchange',
              hintText: balance == null ? null : 'You have $balance',
            ),
          ),
          const SizedBox(height: 12),
          FilledButton(
            onPressed: _busy ? null : _exchange,
            child: Text(_busy ? 'Exchanging...' : 'Exchange coins'),
          ),
        ]),
      ),
    );
  }
}

/// Buy coins. Plans/prices are server-owned; when payments are not
/// set up yet, buying stays disabled with an honest note — no fake
/// checkout, coins only ever credited after confirmed payment.
class _CoinPlansCard extends ConsumerStatefulWidget {
  const _CoinPlansCard();
  @override
  ConsumerState<_CoinPlansCard> createState() => _CoinPlansCardState();
}

class _CoinPlansCardState extends ConsumerState<_CoinPlansCard> {
  String _busy = '';

  Future<void> _buy(CoinPlan plan) async {
    setState(() => _busy = plan.id);
    try {
      await purchaseCoins(ref, plan.id);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(
            content: Text('Order created. Complete payment with the '
                'provider — coins are added only after payment is '
                'confirmed.')));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = '');
    }
  }

  @override
  Widget build(BuildContext context) {
    final plans = ref.watch(coinPlansProvider);
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Buy coins',
              style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          const Text('Top up coins, then exchange them for connects '
              '(10 coins = 1 connect). Coins are in-app credits and '
              'cannot be withdrawn as cash.'),
          const SizedBox(height: 12),
          plans.when(
            loading: () => const ListTile(
              leading: CircularProgressIndicator(),
              title: Text('Loading coin plans...'),
            ),
            error: (error, _) => ListTile(
              leading: const Icon(Icons.cloud_off_outlined),
              title: const Text('Could not load coin plans'),
              subtitle: Text(errorText(error)),
              trailing: TextButton(
                onPressed: () => ref.invalidate(coinPlansProvider),
                child: const Text('Try again'),
              ),
            ),
            data: (data) => Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (!data.purchaseEnabled) ...[
                  const Text('Coin purchases are coming soon — '
                      'payments are not set up yet. You can still earn '
                      'coins by referring friends above.'),
                  const SizedBox(height: 12),
                ],
                if (data.plans.isEmpty)
                  const Text('No coin plans right now.')
                else
                  for (final plan in data.plans)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.toll_outlined),
                      title: Text(
                          '${plan.name}${plan.popular ? ' · Popular' : ''}'),
                      subtitle: Text('${plan.totalCoins} coins'
                          '${plan.bonusCoins > 0 ? ' (incl. ${plan.bonusCoins} bonus)' : ''}'
                          ' · enough for ${plan.connectsValue} connects'),
                      trailing: FilledButton(
                        onPressed: !data.purchaseEnabled ||
                                _busy == plan.id
                            ? null
                            : () => _buy(plan),
                        child: Text(_busy == plan.id
                            ? 'Starting...'
                            : data.purchaseEnabled
                                ? plan.priceLabel
                                : 'Soon'),
                      ),
                    ),
              ],
            ),
          ),
        ]),
      ),
    );
  }
}

class _ConnectTile extends ConsumerStatefulWidget {
  const _ConnectTile({required this.connect});
  final ConnectItem connect;
  @override
  ConsumerState<_ConnectTile> createState() => _ConnectTileState();
}

class _ConnectTileState extends ConsumerState<_ConnectTile> {
  bool _busy = false;

  Future<void> _act(String status, String done) async {
    setState(() => _busy = true);
    try {
      await updateConnectStatus(ref, widget.connect.id, status);
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(done)));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final connect = widget.connect;
    final subtitle = [
      if (connect.incoming == true) 'Sent to you',
      if (connect.incoming == false) 'Sent by you',
      if (connect.area != null) connect.area!,
      if (connect.message != null) connect.message!,
    ].join('\n');
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Expanded(
              child: Text(connect.displayName,
                  style: Theme.of(context).textTheme.titleMedium),
            ),
            Chip(label: Text(connect.statusLabel)),
          ]),
          if (subtitle.isNotEmpty) Text(subtitle),
          if (connect.isPending) ...[
            const SizedBox(height: 8),
            Wrap(spacing: 8, children: [
              if (connect.incoming != false)
                FilledButton(
                  onPressed:
                      _busy ? null : () => _act('accepted', 'Connect accepted.'),
                  child: const Text('Accept'),
                ),
              if (connect.incoming != false)
                OutlinedButton(
                  onPressed:
                      _busy ? null : () => _act('declined', 'Connect declined.'),
                  child: const Text('Decline'),
                ),
              if (connect.incoming != true)
                TextButton(
                  onPressed: _busy
                      ? null
                      : () => _act('cancelled', 'Connect cancelled.'),
                  child: const Text('Cancel connect'),
                ),
            ]),
          ],
        ]),
      ),
    );
  }
}

/// GET /clients with a connect action per client. Shared by
/// [ConnectsScreen] and [ClientsScreen].
class ClientsList extends ConsumerWidget {
  const ClientsList({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final clients = ref.watch(clientsProvider);
    final summary = ref.watch(myConnectsProvider).valueOrNull;
    return clients.when(
      loading: () => const Card(
        child: ListTile(
          leading: CircularProgressIndicator(),
          title: Text('Loading clients...'),
        ),
      ),
      error: (error, _) => Card(
        child: ListTile(
          leading: const Icon(Icons.cloud_off_outlined),
          title: const Text('Could not load clients'),
          subtitle: Text(errorText(error)),
          trailing: TextButton(
            onPressed: () => ref.invalidate(clientsProvider),
            child: const Text('Try again'),
          ),
        ),
      ),
      data: (list) => list.isEmpty
          ? const Card(
              child: ListTile(
                leading: Icon(Icons.people_outline),
                title: Text('No clients yet'),
                subtitle: Text(
                    'Clients who hire near you will appear here. '
                    'Pull down to refresh.'),
              ),
            )
          : Column(children: [
              for (final client in list)
                _ClientTile(
                  client: client,
                  existing: summary?.liveConnectFor(client.id),
                ),
            ]),
    );
  }
}

class _ClientTile extends ConsumerStatefulWidget {
  const _ClientTile({required this.client, this.existing});
  final ClientListing client;
  final ConnectItem? existing;
  @override
  ConsumerState<_ClientTile> createState() => _ClientTileState();
}

class _ClientTileState extends ConsumerState<_ClientTile> {
  bool _busy = false;

  Future<void> _connect() async {
    final message = TextEditingController();
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text('Connect with ${widget.client.name}?'),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          const Text('Introduce yourself. No phone number is shared '
              'by connecting.'),
          const SizedBox(height: 12),
          TextField(
            controller: message,
            maxLines: 3,
            decoration: const InputDecoration(
              labelText: 'Message (optional)',
              hintText: 'e.g. I can help on weekends',
            ),
          ),
        ]),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Send connect'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) {
      // Let the dialog finish its exit animation before disposing.
      Future<void>.delayed(const Duration(milliseconds: 300), message.dispose);
      return;
    }
    setState(() => _busy = true);
    try {
      await createConnect(ref, widget.client.id, message: message.text);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(
            content: Text('Connect sent to ${widget.client.name}.')));
      }
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    } finally {
      Future<void>.delayed(const Duration(milliseconds: 300), message.dispose);
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final existing = widget.existing;
    return Card(
      child: ListTile(
        leading: const CircleAvatar(child: Icon(Icons.person_outline)),
        title: Text(widget.client.name),
        subtitle:
            widget.client.subtitle.isEmpty ? null : Text(widget.client.subtitle),
        trailing: existing != null
            ? Chip(label: Text(existing.statusLabel))
            : FilledButton(
                onPressed: _busy ? null : _connect,
                child: Text(_busy ? 'Sending...' : 'Connect'),
              ),
      ),
    );
  }
}

/// Compact entry point for both dashboards: live balances when the API
/// has answered, plain label otherwise (never blocks the dashboard).
class ConnectsEntryCard extends ConsumerWidget {
  const ConnectsEntryCard({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final summary = ref.watch(myConnectsProvider).valueOrNull;
    final connects = summary?.connectsBalance;
    final coins = summary?.coinsBalance;
    final pending = summary?.pendingCount ?? 0;
    return Card(
      child: ListTile(
        leading: Badge(
          isLabelVisible: pending > 0,
          label: Text('$pending'),
          child: const Icon(Icons.handshake_outlined),
        ),
        title: const Text('Connects & coins'),
        subtitle: Text(connects == null && coins == null
            ? 'Refer friends, earn coins, connect with clients'
            : '${connects ?? 0} connects · ${coins ?? 0} coins'
                '${pending > 0 ? ' · $pending pending' : ''}'),
        trailing: const Icon(Icons.chevron_right),
        onTap: () => context.push('/connects'),
      ),
    );
  }
}
