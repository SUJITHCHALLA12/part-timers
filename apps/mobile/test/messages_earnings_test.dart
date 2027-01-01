import 'package:flutter_test/flutter_test.dart';
import '../lib/features/account/messages_earnings.dart';

void main() {
  test('rupeesLabel formats integer paise exactly, Indian grouping', () {
    expect(rupeesLabel(0), '₹0');
    expect(rupeesLabel(15000), '₹150');
    expect(rupeesLabel(15050), '₹150.50');
    expect(rupeesLabel(15005), '₹150.05');
    expect(rupeesLabel(123456789), '₹12,34,567.89');
    expect(rupeesLabel(-250), '-₹2.50');
  });

  test('conversation and message parse the messaging shapes', () {
    final conversation = Conversation.fromJson({
      'id': 'c1',
      'job_title': 'Cafe helper',
      'application_status': 'hired',
      'other_name': 'Cafe',
      'unread_count': 2,
      'last_message': {
        'body': 'See you at 9',
        'sender_id': 'u2',
        'created_at': '2027-01-01T03:30:00.000Z',
      },
      'last_message_at': '2027-01-01T03:30:00.000Z',
    });
    expect(conversation.unread, 2);
    expect(conversation.lastBody, 'See you at 9');

    final message = ChatMessage.fromJson({
      'id': 'm1',
      'body': 'On my way',
      'mine': true,
      'read_at': null,
      'created_at': '2027-01-01T03:31:00.000Z',
    });
    expect(message.mine, isTrue);
    expect(message.readAt, isNull);
  });

  test('earnings parse summary, monthly and history in paise', () {
    final earnings = EarningsData.fromJson({
      'summary': {
        'currency': 'INR',
        'status': 'expected',
        'payouts': 'coming_soon',
        'expected_total_paise': 45000,
        'completed_jobs': 3,
      },
      'monthly': [
        {'month': '2027-01', 'expected_paise': 45000, 'completed_jobs': 3},
      ],
      'history': {
        'items': [
          {
            'application_id': 'a1',
            'job_title': 'Cafe helper',
            'expected_amount_paise': 15000,
          },
        ],
        'next_cursor': 'cursor-1',
      },
    });
    expect(earnings.expectedTotalPaise, 45000);
    expect(earnings.completedJobs, 3);
    expect(earnings.monthly.single['month'], '2027-01');
    expect(earnings.items.single['job_title'], 'Cafe helper');
    expect(earnings.nextCursor, 'cursor-1');
  });
}
