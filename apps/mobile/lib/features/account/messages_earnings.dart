import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../auth/session.dart';
import '../stub/stub_data.dart';

/// Messages + earnings, wired to the merged backends:
/// GET/POST /api/v1/conversations, .../:id/messages, PATCH .../:id/read,
/// GET /api/v1/me/earnings. Messaging opens only for a hired pair; the
/// API enforces it and its refusal message is shown as-is. Earnings are
/// expected amounts in integer paise, never payouts.

String rupeesLabel(int paise) {
  final sign = paise < 0 ? '-' : '';
  final abs = paise.abs();
  final rupees = (abs ~/ 100).toString();
  // Indian grouping: last 3 digits, then pairs.
  final grouped = rupees.length <= 3
      ? rupees
      : '${_indianHead(rupees.substring(0, rupees.length - 3))},'
          '${rupees.substring(rupees.length - 3)}';
  final rest = abs % 100;
  return '$sign₹$grouped${rest == 0 ? '' : '.${rest.toString().padLeft(2, '0')}'}';
}

String _indianHead(String head) {
  if (head.length <= 2) return head;
  return '${_indianHead(head.substring(0, head.length - 2))},'
      '${head.substring(head.length - 2)}';
}

String _when(DateTime at) =>
    '${at.day}/${at.month}/${at.year} '
    '${at.hour.toString().padLeft(2, '0')}:'
    '${at.minute.toString().padLeft(2, '0')}';

class Conversation {
  const Conversation({
    required this.id,
    required this.jobTitle,
    required this.status,
    required this.unread,
    this.otherName,
    this.lastBody,
    this.lastAt,
  });

  factory Conversation.fromJson(Map<String, dynamic> json) => Conversation(
        id: json['id'] as String,
        jobTitle: json['job_title'] as String? ?? 'Job',
        status: json['application_status'] as String? ?? '',
        unread: (json['unread_count'] as num?)?.toInt() ?? 0,
        otherName: json['other_name'] as String?,
        lastBody: (json['last_message'] as Map?)?['body'] as String?,
        lastAt: json['last_message_at'] == null
            ? null
            : DateTime.parse(json['last_message_at'] as String).toLocal(),
      );

  final String id, jobTitle, status;
  final int unread;
  final String? otherName, lastBody;
  final DateTime? lastAt;
}

class ChatMessage {
  const ChatMessage({
    required this.id,
    required this.body,
    required this.mine,
    required this.createdAt,
    this.readAt,
  });

  factory ChatMessage.fromJson(Map<String, dynamic> json) => ChatMessage(
        id: json['id'] as String,
        body: json['body'] as String? ?? '',
        mine: json['mine'] as bool? ?? false,
        readAt: json['read_at'] == null
            ? null
            : DateTime.parse(json['read_at'] as String).toLocal(),
        createdAt: DateTime.parse(json['created_at'] as String).toLocal(),
      );

  final String id, body;
  final bool mine;
  final DateTime createdAt;
  final DateTime? readAt;
}

final conversationsProvider =
    FutureProvider.autoDispose<List<Conversation>>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return const [];
  final res = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/conversations');
  final rows = res.data?['data'] as List? ?? const [];
  return [
    for (final row in rows)
      Conversation.fromJson(row as Map<String, dynamic>),
  ];
});

Widget _signedOut(BuildContext context, String what) => StateBlock(
      icon: Icons.lock_outline,
      title: 'Sign in to see $what',
      text: 'This is only for your account.',
      action: 'Sign in',
      onAction: () => context.push('/login'),
    );

/// Screen 13 — conversation list from GET /api/v1/conversations.
class MessagesScreen extends ConsumerWidget {
  const MessagesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final conversations = ref.watch(conversationsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Messages')),
      body: session.isLoading && user == null
          ? const Center(child: CircularProgressIndicator())
          : user == null
              ? _signedOut(context, 'messages')
              : RefreshIndicator(
                  onRefresh: () async {
                    ref.invalidate(conversationsProvider);
                    await ref.read(conversationsProvider.future);
                  },
                  child: conversations.when(
                    loading: () => ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: const [
                        Center(child: CircularProgressIndicator()),
                        SizedBox(height: 8),
                        Text('Loading conversations. This can take a '
                            'while on slow networks.'),
                      ],
                    ),
                    error: (error, _) => StateBlock(
                      icon: Icons.cloud_off_outlined,
                      title: 'Could not load messages',
                      text: errorText(error),
                      action: 'Try again',
                      onAction: () => ref.invalidate(conversationsProvider),
                    ),
                    data: (list) => list.isEmpty
                        ? const StateBlock(
                            icon: Icons.chat_outlined,
                            title: 'No conversations yet',
                            text: 'Chat opens after a worker accepts an '
                                'offer. Your phone number stays private '
                                'in chat.',
                          )
                        : ListView(
                            physics: const AlwaysScrollableScrollPhysics(),
                            padding: const EdgeInsets.all(16),
                            children: [
                              for (final c in list)
                                Card(
                                  child: ListTile(
                                    leading: Badge(
                                      isLabelVisible: c.unread > 0,
                                      label: Text('${c.unread}'),
                                      child: const CircleAvatar(
                                          child: Icon(Icons.person_outline)),
                                    ),
                                    title: Text(
                                      c.otherName ?? 'Part-Timers user',
                                      style: TextStyle(
                                        fontWeight: c.unread > 0
                                            ? FontWeight.bold
                                            : FontWeight.normal,
                                      ),
                                    ),
                                    subtitle: Text(
                                      '${c.jobTitle} · '
                                      '${c.status == 'completed' ? 'Work completed' : 'Hired'}'
                                      '${c.lastBody == null ? '\nNo messages yet.' : '\n${c.lastBody}'}'
                                      '${c.lastAt == null ? '' : '\n${_when(c.lastAt!)}'}',
                                    ),
                                    isThreeLine: true,
                                    trailing:
                                        const Icon(Icons.chevron_right),
                                    onTap: () => Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) =>
                                            ChatThreadScreen(conversation: c),
                                      ),
                                    ).then((_) =>
                                        ref.invalidate(conversationsProvider)),
                                  ),
                                ),
                            ],
                          ),
                  ),
                ),
    );
  }
}

/// One hired-pair thread: history (cursor-paged), send, read state.
class ChatThreadScreen extends ConsumerStatefulWidget {
  const ChatThreadScreen({super.key, required this.conversation});
  final Conversation conversation;

  @override
  ConsumerState<ChatThreadScreen> createState() => _ChatThreadScreenState();
}

class _ChatThreadScreenState extends ConsumerState<ChatThreadScreen> {
  final _draft = TextEditingController();
  List<ChatMessage> _messages = const [];
  String? _nextCursor;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _draft.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final session = ref.read(sessionProvider.notifier);
      final res = await session.getAuthed<Map<String, dynamic>>(
          '/api/v1/conversations/${widget.conversation.id}/messages?limit=30');
      final data = res.data?['data'] as Map<String, dynamic>? ?? const {};
      final rows = data['messages'] as List? ?? const [];
      if (!mounted) return;
      setState(() {
        _messages = [
          for (final row in rows)
            ChatMessage.fromJson(row as Map<String, dynamic>),
        ];
        _nextCursor = data['next_cursor'] as String?;
        _loading = false;
      });
      // Opening the thread reads it; failure only leaves badges stale.
      try {
        await session
            .patchAuthed('/api/v1/conversations/${widget.conversation.id}/read');
      } catch (_) {}
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _loading = false;
        _error = errorText(error);
      });
    }
  }

  Future<void> _loadOlder() async {
    final cursor = _nextCursor;
    if (cursor == null || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await ref
          .read(sessionProvider.notifier)
          .getAuthed<Map<String, dynamic>>(
              '/api/v1/conversations/${widget.conversation.id}/messages'
              '?limit=30&cursor=${Uri.encodeQueryComponent(cursor)}');
      final data = res.data?['data'] as Map<String, dynamic>? ?? const {};
      final rows = data['messages'] as List? ?? const [];
      if (!mounted) return;
      setState(() {
        _messages = [
          for (final row in rows)
            ChatMessage.fromJson(row as Map<String, dynamic>),
          ..._messages,
        ];
        _nextCursor = data['next_cursor'] as String?;
      });
    } catch (error) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(errorText(error))));
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    final body = _draft.text.trim();
    if (body.isEmpty || _busy) return;
    setState(() => _busy = true);
    try {
      final res = await ref
          .read(sessionProvider.notifier)
          .postAuthed<Map<String, dynamic>>(
            '/api/v1/conversations/${widget.conversation.id}/messages',
            data: {'body': body},
          );
      final message = ChatMessage.fromJson(
          res.data!['data'] as Map<String, dynamic>);
      if (!mounted) return;
      setState(() => _messages = [..._messages, message]);
      _draft.clear();
    } catch (error) {
      // Hired-pair / blocked / contact-info refusals shown as-is;
      // the draft stays so it can be fixed and resent.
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
    final c = widget.conversation;
    return Scaffold(
      appBar: AppBar(
        title: Text('${c.otherName ?? 'Part-Timers user'} · ${c.jobTitle}'),
      ),
      body: Column(
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Text('Do not share phone numbers or email addresses '
                'here. Chat is only between the hired pair.'),
          ),
          if (_nextCursor != null)
            TextButton(
              onPressed: _busy ? null : _loadOlder,
              child: const Text('Load older messages'),
            ),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? StateBlock(
                        icon: Icons.cloud_off_outlined,
                        title: 'Could not load this chat',
                        text: _error!,
                        action: 'Try again',
                        onAction: _load,
                      )
                    : _messages.isEmpty
                        ? const StateBlock(
                            icon: Icons.chat_outlined,
                            title: 'No messages yet',
                            text: 'Say hello to get started.',
                          )
                        : ListView(
                            padding: const EdgeInsets.all(16),
                            children: [
                              for (final m in _messages)
                                Align(
                                  alignment: m.mine
                                      ? Alignment.centerRight
                                      : Alignment.centerLeft,
                                  child: Card(
                                    color: m.mine
                                        ? Theme.of(context)
                                            .colorScheme
                                            .primaryContainer
                                        : null,
                                    child: Padding(
                                      padding: const EdgeInsets.all(12),
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          Text(m.body),
                                          const SizedBox(height: 4),
                                          Text(
                                            '${m.mine ? 'You' : (c.otherName ?? 'Them')}'
                                            ' · ${_when(m.createdAt)}'
                                            '${m.mine ? (m.readAt != null ? ' · Read' : ' · Sent') : ''}',
                                            style: Theme.of(context)
                                                .textTheme
                                                .bodySmall,
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: TextField(
                      controller: _draft,
                      maxLength: 2000,
                      maxLines: 4,
                      minLines: 1,
                      decoration: const InputDecoration(
                        labelText: 'Message',
                        hintText: 'Write a message…',
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: _busy ? null : _send,
                    child: Text(_busy ? 'Sending…' : 'Send'),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Opens (or creates) the hired-pair conversation for an application
/// and pushes its thread. Refusals are shown as-is.
Future<void> openChatForApplication(
    BuildContext context, WidgetRef ref, String applicationId) async {
  try {
    final res = await ref
        .read(sessionProvider.notifier)
        .postAuthed<Map<String, dynamic>>('/api/v1/conversations',
            data: {'application_id': applicationId});
    final conversation =
        Conversation.fromJson(res.data!['data'] as Map<String, dynamic>);
    if (!context.mounted) return;
    await Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => ChatThreadScreen(conversation: conversation),
    ));
    ref.invalidate(conversationsProvider);
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(errorText(error))));
    }
  }
}

class EarningsData {
  const EarningsData({
    required this.expectedTotalPaise,
    required this.completedJobs,
    required this.monthly,
    required this.items,
    this.nextCursor,
  });

  factory EarningsData.fromJson(Map<String, dynamic> json) {
    final summary = json['summary'] as Map<String, dynamic>? ?? const {};
    final history = json['history'] as Map<String, dynamic>? ?? const {};
    return EarningsData(
      expectedTotalPaise:
          (summary['expected_total_paise'] as num?)?.toInt() ?? 0,
      completedJobs: (summary['completed_jobs'] as num?)?.toInt() ?? 0,
      monthly: [
        for (final row in json['monthly'] as List? ?? const [])
          row as Map<String, dynamic>,
      ],
      items: [
        for (final row in history['items'] as List? ?? const [])
          row as Map<String, dynamic>,
      ],
      nextCursor: history['next_cursor'] as String?,
    );
  }

  final int expectedTotalPaise, completedJobs;
  final List<Map<String, dynamic>> monthly, items;
  final String? nextCursor;
}

final earningsProvider =
    FutureProvider.autoDispose<EarningsData?>((ref) async {
  final user = await ref.watch(sessionProvider.future);
  if (user == null) return null;
  final res = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>('/api/v1/me/earnings?limit=20');
  return EarningsData.fromJson(
      res.data?['data'] as Map<String, dynamic>? ?? const {});
});

const _monthNames = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

String _monthLabel(String month) {
  final parts = month.split('-');
  if (parts.length != 2) return month;
  final m = int.tryParse(parts[1]) ?? 0;
  if (m < 1 || m > 12) return month;
  return '${_monthNames[m - 1]} ${parts[0]}';
}

/// Screen 16 — expected earnings from GET /api/v1/me/earnings.
class EarningsScreen extends ConsumerStatefulWidget {
  const EarningsScreen({super.key});

  @override
  ConsumerState<EarningsScreen> createState() => _EarningsScreenState();
}

class _EarningsScreenState extends ConsumerState<EarningsScreen> {
  List<Map<String, dynamic>> _more = const [];
  String? _cursor;
  bool _cursorSet = false;
  bool _busy = false;

  Future<void> _loadMore(String cursor) async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final res = await ref
          .read(sessionProvider.notifier)
          .getAuthed<Map<String, dynamic>>('/api/v1/me/earnings?limit=20'
              '&cursor=${Uri.encodeQueryComponent(cursor)}');
      final page = EarningsData.fromJson(
          res.data?['data'] as Map<String, dynamic>? ?? const {});
      if (!mounted) return;
      setState(() {
        _more = [..._more, ...page.items];
        _cursor = page.nextCursor;
        _cursorSet = true;
      });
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
    final session = ref.watch(sessionProvider);
    final user = session.valueOrNull;
    final earnings = ref.watch(earningsProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Earnings')),
      body: session.isLoading && user == null
          ? const Center(child: CircularProgressIndicator())
          : user == null
              ? _signedOut(context, 'earnings')
              : RefreshIndicator(
                  onRefresh: () async {
                    setState(() {
                      _more = const [];
                      _cursor = null;
                      _cursorSet = false;
                    });
                    ref.invalidate(earningsProvider);
                    await ref.read(earningsProvider.future);
                  },
                  child: earnings.when(
                    loading: () => ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(16),
                      children: const [
                        Center(child: CircularProgressIndicator()),
                        SizedBox(height: 8),
                        Text('Loading earnings. This can take a while '
                            'on slow networks.'),
                      ],
                    ),
                    error: (error, _) => StateBlock(
                      icon: Icons.cloud_off_outlined,
                      title: 'Could not load earnings',
                      text: errorText(error),
                      action: 'Try again',
                      onAction: () => ref.invalidate(earningsProvider),
                    ),
                    data: (data) {
                      if (data == null) return _signedOut(context, 'earnings');
                      final items = [...data.items, ..._more];
                      final next = _cursorSet ? _cursor : data.nextCursor;
                      return ListView(
                        physics: const AlwaysScrollableScrollPhysics(),
                        padding: const EdgeInsets.all(16),
                        children: [
                          const Text('Expected earnings from completed '
                              'jobs. Payouts are coming soon — nothing '
                              'here has been paid through Part-Timers '
                              'yet, and no fee is promised or deducted.'),
                          const SizedBox(height: 12),
                          Card(
                            child: ListTile(
                              leading: const Icon(Icons.payments_outlined),
                              title: Text(
                                  rupeesLabel(data.expectedTotalPaise)),
                              subtitle: Text('Expected total · '
                                  '${data.completedJobs} completed '
                                  'job${data.completedJobs == 1 ? '' : 's'}'),
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text('Last 12 months',
                              style: Theme.of(context).textTheme.titleMedium),
                          Card(
                            child: Column(
                              children: [
                                for (final m in data.monthly)
                                  ListTile(
                                    dense: true,
                                    title: Text(
                                        _monthLabel('${m['month']}')),
                                    trailing: Text(
                                      '${rupeesLabel((m['expected_paise'] as num?)?.toInt() ?? 0)}'
                                      '${(m['completed_jobs'] as num?)?.toInt() == 0 ? '' : ' · ${m['completed_jobs']} job${m['completed_jobs'] == 1 ? '' : 's'}'}',
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 16),
                          Text('History',
                              style: Theme.of(context).textTheme.titleMedium),
                          if (items.isEmpty)
                            const Card(
                              child: ListTile(
                                title: Text('No completed jobs yet'),
                                subtitle: Text('Completed work will appear '
                                    'here with its expected amount.'),
                              ),
                            ),
                          for (final item in items)
                            Card(
                              child: ListTile(
                                title: Text('${item['job_title']}'),
                                subtitle: Text(
                                  '${item['area']} · ${item['category']}'
                                  '${item['employer_display_name'] == null ? '' : ' · ${item['employer_display_name']}'}'
                                  '\n${_when(DateTime.parse('${item['completed_at']}').toLocal())}',
                                ),
                                isThreeLine: true,
                                trailing: Text(
                                  '${rupeesLabel((item['expected_amount_paise'] as num?)?.toInt() ?? 0)}'
                                  '\nexpected · per ${item['pay_period']}',
                                  textAlign: TextAlign.end,
                                ),
                              ),
                            ),
                          if (next != null)
                            FilledButton(
                              onPressed: _busy ? null : () => _loadMore(next),
                              child: Text(_busy ? 'Loading…' : 'Load more'),
                            ),
                        ],
                      );
                    },
                  ),
                ),
    );
  }
}
