import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';

/// One rating on a completed hire, from
/// GET /api/v1/applications/:id/ratings. Only the two parties can read
/// these; no names or phone numbers are returned.
class Rating {
  const Rating({
    required this.id,
    required this.raterId,
    required this.rateeId,
    required this.score,
    this.comment,
  });

  factory Rating.fromJson(Map<String, dynamic> json) => Rating(
        id: json['id'] as String,
        raterId: json['rater_id'] as String,
        rateeId: json['ratee_id'] as String,
        score: (json['score'] as num).toInt(),
        comment: json['comment'] as String?,
      );

  final String id, raterId, rateeId;
  final int score;
  final String? comment;
}

List<Rating> parseRatings(Object? body) {
  final rows = body is Map ? body['data'] as List? ?? const [] : const [];
  return [
    for (final row in rows) Rating.fromJson(row as Map<String, dynamic>),
  ];
}

Widget _stars(int score) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (var i = 1; i <= 5; i++)
          Icon(i <= score ? Icons.star : Icons.star_border, size: 18),
      ],
    );

/// Close-out actions for a hire, shared by the worker's applications
/// and the employer's applicants: either party confirms completion,
/// only the employer can mark a no-show, and only completed work can
/// be rated (once per party). The server has the final say; its
/// refusal message is shown as-is.
class OutcomeRatingActions extends ConsumerStatefulWidget {
  const OutcomeRatingActions({
    super.key,
    required this.applicationId,
    required this.status,
    required this.isEmployer,
    required this.onChanged,
  });

  final String applicationId, status;
  final bool isEmployer;

  /// Called after the server accepts an outcome or rating, so the
  /// parent list can refetch its rows.
  final VoidCallback onChanged;

  @override
  ConsumerState<OutcomeRatingActions> createState() =>
      _OutcomeRatingActionsState();
}

class _OutcomeRatingActionsState extends ConsumerState<OutcomeRatingActions> {
  final _comment = TextEditingController();
  bool _busy = false;
  int _score = 0;
  Future<List<Rating>>? _ratings;

  @override
  void initState() {
    super.initState();
    if (widget.status == 'completed') _ratings = _loadRatings();
  }

  @override
  void didUpdateWidget(OutcomeRatingActions oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.applicationId != oldWidget.applicationId) {
      // A reused slot in an unkeyed list must never show or post the
      // previous application's ratings or draft.
      _score = 0;
      _comment.clear();
      _ratings = widget.status == 'completed' ? _loadRatings() : null;
    } else if (widget.status == 'completed' && _ratings == null) {
      _ratings = _loadRatings();
    }
  }

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<List<Rating>> _loadRatings() async {
    final response = await ref
        .read(sessionProvider.notifier)
        .getAuthed<Map<String, dynamic>>(
            '/api/v1/applications/${widget.applicationId}/ratings');
    return parseRatings(response.data);
  }

  void _snack(String text) {
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(text)));
    }
  }

  Future<void> _outcome(String outcome) async {
    if (outcome == 'no_show') {
      final confirmed = await showDialog<bool>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('Mark as no-show?'),
          content: const Text(
              'This closes the hire as a no-show. It cannot be undone, '
              'and no rating can be given for it.'),
          actions: [
            TextButton(
                onPressed: () => Navigator.pop(context, false),
                child: const Text('Cancel')),
            FilledButton(
                onPressed: () => Navigator.pop(context, true),
                child: const Text('Mark no-show')),
          ],
        ),
      );
      if (confirmed != true || !mounted) return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).postAuthed(
            '/api/v1/applications/${widget.applicationId}/outcome',
            data: {'outcome': outcome},
          );
      _snack(outcome == 'completed'
          ? 'Marked completed. You can rate each other now.'
          : 'Marked as no-show.');
      widget.onChanged();
    } catch (error) {
      _snack(errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _rate() async {
    if (_score < 1) {
      _snack('Pick a star rating first.');
      return;
    }
    final comment = _comment.text.trim();
    setState(() => _busy = true);
    try {
      await ref.read(sessionProvider.notifier).postAuthed(
            '/api/v1/applications/${widget.applicationId}/rating',
            data: {
              'score': _score,
              if (comment.isNotEmpty) 'comment': comment,
            },
          );
      _snack('Rating sent. Thank you.');
      setState(() => _ratings = _loadRatings());
      widget.onChanged();
    } catch (error) {
      _snack(errorText(error));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final myId = ref.watch(sessionProvider).valueOrNull?.id;
    if (widget.status == 'hired') {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const SizedBox(height: 8),
          const Text('Work finished? Mark it completed so you can '
              'rate each other.'),
          const SizedBox(height: 8),
          Wrap(spacing: 8, children: [
            FilledButton(
              onPressed: _busy ? null : () => _outcome('completed'),
              child: const Text('Mark completed'),
            ),
            if (widget.isEmployer)
              OutlinedButton(
                onPressed: _busy ? null : () => _outcome('no_show'),
                child: const Text('Mark no-show'),
              ),
          ]),
        ],
      );
    }
    if (widget.status != 'completed') return const SizedBox.shrink();
    return FutureBuilder<List<Rating>>(
      future: _ratings,
      builder: (context, snapshot) {
        if (snapshot.connectionState == ConnectionState.waiting) {
          return const Padding(
            padding: EdgeInsets.only(top: 8),
            child: LinearProgressIndicator(),
          );
        }
        if (snapshot.hasError) {
          return Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(children: [
              Expanded(child: Text(errorText(snapshot.error!))),
              TextButton(
                onPressed: () =>
                    setState(() => _ratings = _loadRatings()),
                child: const Text('Retry'),
              ),
            ]),
          );
        }
        final ratings = snapshot.data ?? const <Rating>[];
        final mine =
            ratings.where((r) => myId != null && r.raterId == myId).firstOrNull;
        final theirs =
            ratings.where((r) => myId == null || r.raterId != myId).firstOrNull;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const SizedBox(height: 8),
            if (theirs != null) ...[
              Row(children: [
                const Text('Rating you received: '),
                _stars(theirs.score),
              ]),
              if (theirs.comment != null && theirs.comment!.isNotEmpty)
                Text('"${theirs.comment}"'),
              const SizedBox(height: 8),
            ],
            if (mine != null) ...[
              Row(children: [
                const Text('Your rating: '),
                _stars(mine.score),
              ]),
              if (mine.comment != null && mine.comment!.isNotEmpty)
                Text('"${mine.comment}"'),
            ] else ...[
              Text(widget.isEmployer
                  ? 'Rate this worker'
                  : 'Rate this employer'),
              Row(children: [
                for (var i = 1; i <= 5; i++)
                  IconButton(
                    tooltip: '$i star${i == 1 ? '' : 's'}',
                    icon: Icon(
                        i <= _score ? Icons.star : Icons.star_border),
                    onPressed:
                        _busy ? null : () => setState(() => _score = i),
                  ),
              ]),
              TextField(
                controller: _comment,
                maxLength: 280,
                decoration: const InputDecoration(
                  labelText: 'Comment (optional)',
                ),
              ),
              const SizedBox(height: 8),
              FilledButton(
                onPressed: _busy ? null : _rate,
                child: const Text('Send rating'),
              ),
            ],
          ],
        );
      },
    );
  }
}
