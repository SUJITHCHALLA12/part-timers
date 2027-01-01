import 'package:flutter_test/flutter_test.dart';
import '../lib/features/connects/data.dart';
import '../lib/features/roles.dart';

void main() {
  group('roles', () {
    test('client and employer are the same hiring side', () {
      expect(isClientOnlyRole('client'), isTrue);
      expect(isClientOnlyRole('employer'), isTrue);
      expect(isClientOnlyRole('worker'), isFalse);
      expect(isClientOnlyRole('both'), isFalse);
      expect(canHireRole('both'), isTrue);
      expect(canWorkRole('both'), isTrue);
      expect(isWorkerOnlyRole(null), isFalse); // offline: do not lock out
    });
  });

  group('request bodies', () {
    test('canonical snake_case, no alias fields', () {
      expect(referralRedeemBody(' ab12 '), {'code': 'AB12'});
      expect(coinsExchangeBody(50), {'coins': 50});
      expect(createConnectBody('c1'), {'client_id': 'c1'});
      expect(createConnectBody('c1', message: ' hi '),
          {'client_id': 'c1', 'message': 'hi'});
      expect(createConnectBody('c1', message: '  '), {'client_id': 'c1'});
      expect(connectStatusBody('accepted'), {'status': 'accepted'});
    });
  });

  group('parseConnectsSummary', () {
    test('data wrapper with balances, referral and connects', () {
      final summary = parseConnectsSummary({
        'data': {
          'connects_balance': 7,
          'coins_balance': 120,
          'referral_code': 'SUJITH1',
          'referrals_count': 3,
          'coins_per_connect': 10,
          'connects': [
            {
              'id': 'k1',
              'status': 'pending',
              'direction': 'incoming',
              'client': {'id': 'c1', 'display_name': 'Cafe', 'area': 'Tadipatri'},
            },
            {
              'id': 'k2',
              'status': 'accepted',
              'direction': 'outgoing',
              'client_id': 'c2',
              'client_name': 'Shop',
            },
          ],
        },
      });
      expect(summary.connectsBalance, 7);
      expect(summary.coinsBalance, 120);
      expect(summary.referralCode, 'SUJITH1');
      expect(summary.coinsPerConnect, 10);
      expect(summary.pendingCount, 1);
      expect(summary.connectedCount, 1);
      expect(summary.connects.first.displayName, 'Cafe');
      expect(summary.connects.first.incoming, isTrue);
      expect(summary.liveConnectFor('c2')?.id, 'k2');
      expect(summary.liveConnectFor('nobody'), isNull);
    });

    test('bare list and empty bodies do not crash', () {
      expect(parseConnectsSummary(null).connects, isEmpty);
      expect(parseConnectsSummary('nope').connectsBalance, isNull);
      final bare = parseConnectsSummary([
        {'id': 'k1', 'status': 'sent'},
      ]);
      expect(bare.connects.single.isPending, isTrue);
      expect(bare.connects.single.incoming, isNull);
    });
  });

  group('parseClients', () {
    test('data wrapper, public fields only, id-less rows dropped', () {
      final clients = parseClients({
        'data': [
          {
            'id': 'c1',
            'display_name': 'Cafe',
            'area': 'Tadipatri',
            'employer_type': 'business',
            'open_jobs_count': 2,
            'rating': 4.5,
          },
          {'display_name': 'No id'},
        ],
      });
      expect(clients, hasLength(1));
      expect(clients.single.subtitle,
          'Business · Tadipatri · 2 open jobs · ★ 4.5');
    });

    test('bare list and junk', () {
      expect(parseClients(null), isEmpty);
      expect(
          parseClients([
            {'client_id': 'c9', 'name': 'Home'}
          ]).single.id,
          'c9');
    });
  });

  group('coin plans', () {
    test('parses plans and disabled purchase state', () {
      final plans = parseCoinPlans({
        'data': {
          'purchase_enabled': false,
          'plans': [
            {
              'id': 'plus', 'name': 'Plus', 'total_coins': 330,
              'bonus_coins': 30, 'price_paise': 12900,
              'connects_value': 33, 'popular': true,
            },
          ],
        },
      });
      expect(plans.purchaseEnabled, isFalse);
      expect(plans.plans.single.totalCoins, 330);
      expect(plans.plans.single.priceLabel, '₹129');
      expect(coinPurchaseBody('plus', 'key-1'),
          {'plan_id': 'plus', 'idempotency_key': 'key-1'});
    });
  });
}
