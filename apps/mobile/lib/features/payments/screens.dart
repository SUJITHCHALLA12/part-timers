import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../auth/session.dart';

/// Payment details, pre-launch: masked storage only. Full bank account
/// numbers are never entered here; they will be confirmed later on the
/// payment provider's own screen. Fees are not final, so no fee amount
/// is promised anywhere on this screen.
/// Billing save body: a typed GSTIN wins, otherwise an explicit
/// clear removes the saved one; omitting both preserves it.
Map<String, dynamic> billingBody(String name, String gstin, bool clearGstin) =>
    {
      'billing_name': name,
      if (gstin.isNotEmpty) 'gstin': gstin
      else if (clearGstin) 'clear_gstin': true,
    };

class PaymentDetailsScreen extends ConsumerStatefulWidget {
  const PaymentDetailsScreen({super.key});
  @override
  ConsumerState<PaymentDetailsScreen> createState() =>
      _PaymentDetailsScreenState();
}

class _PaymentDetailsScreenState extends ConsumerState<PaymentDetailsScreen> {
  Map<String, dynamic>? _data;
  Object? _error;
  bool _loading = true;
  bool _busy = false;
  String _type = 'upi';
  bool _clearGstin = false;
  final _holder = TextEditingController();
  final _upi = TextEditingController();
  final _last4 = TextEditingController();
  final _ifsc = TextEditingController();
  final _billingName = TextEditingController();
  final _gstin = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in [_holder, _upi, _last4, _ifsc, _billingName, _gstin]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _load() async {
    setState(() { _loading = true; _error = null; });
    try {
      final res = await ref.read(sessionProvider.notifier)
          .getAuthed<Map<String, dynamic>>('/api/v1/me/payout-methods');
      final data = res.data?['data'];
      if (!mounted) return;
      setState(() {
        _data = data is Map ? Map<String, dynamic>.from(data) : null;
        _loading = false;
        final billing = _data?['billing'];
        _clearGstin = false;
        if (billing is Map) {
          _billingName.text = '${billing['billing_name'] ?? ''}';
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() { _error = e; _loading = false; });
    }
  }

  void _snack(String message) {
    if (mounted) {
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(message)));
    }
  }

  Future<void> _run(Future<void> Function() fn, String done) async {
    setState(() => _busy = true);
    try {
      await fn();
      _snack(done);
      await _load();
    } catch (e) {
      _snack(errorText(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _saveMethod() {
    final holder = _holder.text.trim();
    if (holder.length < 2) {
      _snack('Enter the account holder name.');
      return Future.value();
    }
    final Map<String, dynamic> body;
    if (_type == 'upi') {
      final upi = _upi.text.trim();
      if (!RegExp(r'^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,63}$')
          .hasMatch(upi)) {
        _snack('Enter a valid UPI ID like name@bank.');
        return Future.value();
      }
      body = {'type': 'upi', 'holder_name': holder, 'upi_id': upi};
    } else {
      if (!RegExp(r'^[0-9]{4}$').hasMatch(_last4.text.trim())) {
        _snack('Enter only the last 4 digits of the account number.');
        return Future.value();
      }
      final ifsc = _ifsc.text.trim().toUpperCase();
      if (!RegExp(r'^[A-Z]{4}0[A-Z0-9]{6}$').hasMatch(ifsc)) {
        _snack('Enter a valid IFSC code.');
        return Future.value();
      }
      body = {
        'type': 'bank', 'holder_name': holder,
        'bank_last4': _last4.text.trim(), 'ifsc': ifsc,
      };
    }
    return _run(
      () => ref.read(sessionProvider.notifier)
          .putAuthed<Map<String, dynamic>>('/api/v1/me/payout-methods', data: body),
      'Payout method saved (masked).',
    );
  }

  Future<void> _saveBilling() {
    final name = _billingName.text.trim();
    if (name.length < 2) {
      _snack('Enter the billing name.');
      return Future.value();
    }
    final gstin = _clearGstin ? '' : _gstin.text.trim().toUpperCase();
    if (gstin.isNotEmpty &&
        !RegExp(r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$')
            .hasMatch(gstin)) {
      _snack('Enter a valid 15-character GSTIN, or leave it empty.');
      return Future.value();
    }
    return _run(
      () => ref.read(sessionProvider.notifier).putAuthed<Map<String, dynamic>>(
        '/api/v1/me/billing-profile',
        data: billingBody(name, gstin, _clearGstin),
      ),
      'Billing details saved.',
    );
  }

  @override
  Widget build(BuildContext context) {
    final methods = (_data?['payout_methods'] as List?) ?? const [];
    final billing = _data?['billing'];
    return Scaffold(
      appBar: AppBar(title: const Text('Payment details')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(errorText(_error!)),
                  const SizedBox(height: 12),
                  FilledButton(onPressed: _load, child: const Text('Retry')),
                ]))
              : ListView(padding: const EdgeInsets.all(16), children: [
                  const Card(child: Padding(
                    padding: EdgeInsets.all(16),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Payments are coming soon',
                            style: TextStyle(fontWeight: FontWeight.bold)),
                        SizedBox(height: 8),
                        Text('Save your details now and we will ask you to '
                            'confirm them with our payment provider before '
                            'the first payout. Nothing is charged or paid '
                            'out yet.'),
                        SizedBox(height: 8),
                        Text('How fees will work is still being finalised '
                            'and will be confirmed before payments launch. '
                            'No fee is charged today.'),
                        SizedBox(height: 8),
                        Text('Only you can see these details. Employers and '
                            'workers never see them. We store only a masked '
                            'version (for example te***@okbank or '
                            '••••1234), never your full bank account or '
                            'card number. Deleting your account deletes '
                            'these details too.'),
                      ],
                    ),
                  )),
                  const SizedBox(height: 16),
                  const Text('How you get paid (workers)',
                      style: TextStyle(
                          fontSize: 16, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  if (methods.isEmpty)
                    const Text('No payout method saved yet. Add one below '
                        'so you are ready when payouts launch.'),
                  for (final raw in methods)
                    if (raw is Map)
                      Card(child: ListTile(
                        leading: Icon(raw['type'] == 'upi'
                            ? Icons.account_balance_wallet_outlined
                            : Icons.account_balance_outlined),
                        title: Text(
                            '${raw['type'] == 'upi' ? 'UPI' : 'Bank'} ${raw['masked'] ?? ''}'),
                        subtitle: Text([
                          '${raw['holder_name'] ?? ''}',
                          if (raw['ifsc'] != null) '${raw['ifsc']}',
                          if (raw['is_default'] == true) 'Default',
                          raw['verification_status'] == 'verified'
                              ? 'Verified' : 'Verification pending',
                        ].join(' · ')),
                        trailing: IconButton(
                          icon: const Icon(Icons.delete_outline),
                          tooltip: 'Remove',
                          onPressed: _busy ? null : () => _run(
                            () => ref.read(sessionProvider.notifier)
                                .deleteAuthed<Map<String, dynamic>>(
                                    '/api/v1/me/payout-methods/${raw['id']}'),
                            'Removed.',
                          ),
                        ),
                      )),
                  const SizedBox(height: 12),
                  Wrap(spacing: 8, children: [
                    ChoiceChip(
                      label: const Text('UPI'),
                      selected: _type == 'upi',
                      onSelected: (_) => setState(() => _type = 'upi'),
                    ),
                    ChoiceChip(
                      label: const Text('Bank account'),
                      selected: _type == 'bank',
                      onSelected: (_) => setState(() => _type = 'bank'),
                    ),
                  ]),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _holder,
                    decoration: const InputDecoration(
                        labelText: 'Account holder name',
                        border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 12),
                  if (_type == 'upi')
                    TextField(
                      controller: _upi,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                          labelText: 'UPI ID',
                          hintText: 'yourname@bank',
                          border: OutlineInputBorder()),
                    )
                  else ...[
                    TextField(
                      controller: _last4,
                      keyboardType: TextInputType.number,
                      maxLength: 4,
                      decoration: const InputDecoration(
                          labelText: 'Last 4 digits of account number',
                          border: OutlineInputBorder()),
                    ),
                    const Text('Only the last 4 digits — never enter your '
                        'full account number here. You will confirm the '
                        'full number later on the payment provider\'s '
                        'own screen.'),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _ifsc,
                      textCapitalization: TextCapitalization.characters,
                      decoration: const InputDecoration(
                          labelText: 'IFSC code',
                          hintText: 'SBIN0123456',
                          border: OutlineInputBorder()),
                    ),
                  ],
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _saveMethod,
                    child: Text(_busy ? 'Saving…' : 'Save payout method'),
                  ),
                  const SizedBox(height: 24),
                  const Text('Billing details (employers)',
                      style: TextStyle(
                          fontSize: 16, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  if (billing is Map)
                    Card(child: ListTile(
                      leading: const Icon(Icons.receipt_long_outlined),
                      title: Text('${billing['billing_name'] ?? ''}'),
                      subtitle: Text([
                        if (billing['gstin_masked'] != null)
                          'GSTIN ${billing['gstin_masked']}',
                        billing['verification_status'] == 'verified'
                            ? 'Verified' : 'Verification pending',
                      ].join(' · ')),
                      trailing: IconButton(
                        icon: const Icon(Icons.delete_outline),
                        tooltip: 'Remove',
                        onPressed: _busy ? null : () => _run(
                          () => ref.read(sessionProvider.notifier)
                              .deleteAuthed<Map<String, dynamic>>(
                                  '/api/v1/me/billing-profile'),
                          'Billing details removed.',
                        ),
                      ),
                    )),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _billingName,
                    decoration: const InputDecoration(
                        labelText: 'Billing name (person or business)',
                        border: OutlineInputBorder()),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: _gstin,
                    enabled: !_clearGstin,
                    textCapitalization: TextCapitalization.characters,
                    maxLength: 15,
                    decoration: const InputDecoration(
                        labelText: 'GSTIN (optional, for GST invoices)',
                        hintText: '27ABCDE1234F1Z5',
                        border: OutlineInputBorder()),
                  ),
                  if (billing is Map && billing['gstin_masked'] != null)
                    CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      controlAffinity: ListTileControlAffinity.leading,
                      title: Text(
                          'Remove saved GSTIN (${billing['gstin_masked']})'),
                      value: _clearGstin,
                      onChanged: _busy
                          ? null
                          : (v) => setState(() {
                                _clearGstin = v ?? false;
                                if (_clearGstin) _gstin.clear();
                              }),
                    ),
                  const SizedBox(height: 16),
                  FilledButton(
                    onPressed: _busy ? null : _saveBilling,
                    child: Text(_busy ? 'Saving…' : 'Save billing details'),
                  ),
                  const SizedBox(height: 24),
                  const Text('Receipts',
                      style: TextStyle(
                          fontSize: 16, fontWeight: FontWeight.bold)),
                  const SizedBox(height: 8),
                  const Text('No receipts yet. Receipts will appear here '
                      'once payments launch and you pay for a completed '
                      'job through Part-Timers.'),
                ]),
    );
  }
}
