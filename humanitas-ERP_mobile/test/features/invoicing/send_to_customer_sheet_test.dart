import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/invoicing/widgets/send_to_customer_sheet.dart';

void main() {
  test('reads the sharing answer: links, the active link and the recipients', () {
    final s = SharingInfo.fromJson({
      'links': [
        {'id': 'l2', 'url': null, 'views': 5, 'expires_at': null},
        {'id': 'l1', 'url': 'https://erp.example.et/d/acme/T', 'views': 2, 'expires_at': '2027-12-25T00:00:00Z'},
      ],
      'messages': [{'id': 'm1'}, {'id': 'm2'}],
      'recipients': {'email': 'abebe@example.et', 'phone': '+251911223344'},
    });
    expect(s.links.length, 2);
    expect(s.activeLink?.id, 'l1');
    expect(s.activeLink?.views, 2);
    expect(s.activeLink?.expiresAt?.year, 2027);
    expect(s.email, 'abebe@example.et');
    expect(s.phone, '+251911223344');
    expect(s.messagesSent, 2);
  });

  test('no link and no recipients', () {
    final s = SharingInfo.fromJson({'links': [], 'recipients': {'email': null, 'phone': null}});
    expect(s.activeLink, isNull);
    expect(s.email, isNull);
    expect(s.messagesSent, 0);
  });

  test('one line per channel from the send answer', () {
    expect(sendResultLines({
      'results': [
        {'channel': 'email', 'status': 'sent', 'recipient': 'abebe@example.et', 'error': null},
        {'channel': 'sms', 'status': 'failed', 'recipient': '+251911223344', 'error': 'Low balance'},
        {'channel': 'sms', 'status': 'skipped', 'recipient': null, 'error': null},
      ],
    }), ['Email sent to abebe@example.et', 'SMS not sent: Low balance', 'SMS not sent: skipped']);
    expect(sendResultLines({}), isEmpty);
  });
}
