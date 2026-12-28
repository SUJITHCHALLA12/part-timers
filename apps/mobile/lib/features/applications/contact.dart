import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../auth/session.dart';

/// Contact details revealed only after the worker accepts an offer,
/// from GET /api/v1/applications/:applicationId/contact. Both parties
/// (worker and employer) use the same endpoint and get the other
/// party's number.
class HiredContact {
  const HiredContact({required this.phone, required this.area});

  factory HiredContact.fromJson(Map<String, dynamic> json) => HiredContact(
        phone: json['contact_phone'] as String,
        area: json['area'] as String,
      );

  final String phone, area;

  Uri get callUri => Uri(scheme: 'tel', path: phone.replaceAll(' ', ''));
  Uri get whatsAppUri =>
      Uri.parse('https://wa.me/${phone.replaceAll(RegExp(r'[^0-9]'), '')}');
}

HiredContact parseHiredContact(Object? body) {
  final data = body is Map ? body['data'] : null;
  if (data is! Map<String, dynamic>) {
    throw const FormatException('Contact details were not returned.');
  }
  return HiredContact.fromJson(data);
}

Future<HiredContact> fetchApplicationContact(
    WidgetRef ref, String applicationId) async {
  final response = await ref
      .read(sessionProvider.notifier)
      .getAuthed<Map<String, dynamic>>(
          '/api/v1/applications/$applicationId/contact');
  return parseHiredContact(response.data);
}

/// Fetches the contact (the API refuses before offer acceptance) and
/// shows Call / WhatsApp actions. The number is never part of list
/// responses; it is fetched only when the user asks for it.
Future<void> showApplicationContact(
  BuildContext context,
  WidgetRef ref, {
  required String applicationId,
  required String title,
}) async {
  HiredContact contact;
  try {
    contact = await fetchApplicationContact(ref, applicationId);
  } catch (error) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(
          content: Text(error is FormatException
              ? error.message
              : errorText(error))));
    }
    return;
  }
  if (!context.mounted) return;
  await showDialog<void>(
    context: context,
    builder: (context) => AlertDialog(
      title: Text(title),
      content: SelectableText('Phone: ${contact.phone}\nArea: ${contact.area}'),
      actions: [
        TextButton(
          onPressed: () => _open(context, contact.whatsAppUri, contact.phone),
          child: const Text('WhatsApp'),
        ),
        FilledButton(
          onPressed: () => _open(context, contact.callUri, contact.phone),
          child: const Text('Call'),
        ),
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Done'),
        ),
      ],
    ),
  );
}

Future<void> _open(BuildContext context, Uri uri, String phone) async {
  var opened = false;
  try {
    opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {
    opened = false;
  }
  if (!opened && context.mounted) {
    ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Could not open that app. Number: $phone')));
  }
}
