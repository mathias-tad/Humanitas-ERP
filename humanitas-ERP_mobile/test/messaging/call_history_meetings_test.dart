import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/messaging/providers/messaging_provider.dart';
import 'package:humanitas_erp_mobile/features/messaging/repositories/messaging_repository.dart';
import 'package:humanitas_erp_mobile/features/messaging/screens/call_history_screen.dart';
import 'package:humanitas_erp_mobile/features/messaging/screens/meetings_screen.dart';

class _FakeMessagingRepo extends Fake implements MessagingRepository {

  @override
  Future<Map<String, dynamic>> getCallHistory({
    int page = 1,
    int limit = 25,
    String? kind,
    String? endReason,
  }) async {
    return {
      'data': [
        {
          'id': 'cs-1',
          'conversation_title': 'Sales Team',
          'kind': 'video',
          'end_reason': 'completed',
          'duration_seconds': 95,
          'source_model': 'crm_lead',
        },
      ],
      'meta': {'total': 1, 'page': 1, 'limit': 25},
    };
  }

  @override
  Future<List<Map<String, dynamic>>> listMeetings() async {
    return [
      {
        'id': 'm1',
        'title': 'Weekly Sync',
        'scheduled_for': '2027-01-02T10:00:00Z',
        'duration_minutes': 30,
        'join_token': 'tok-1',
        'join_url': '/call/guest/t1/tok-1',
      },
    ];
  }
}

void main() {
  testWidgets('CallHistoryScreen displays call history items', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          messagingRepositoryProvider.overrideWithValue(_FakeMessagingRepo()),
        ],
        child: const MaterialApp(home: CallHistoryScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Call History'), findsOneWidget);
    expect(find.text('Sales Team'), findsOneWidget);
    expect(find.text('completed · 1:35'), findsOneWidget);
  });

  testWidgets('MeetingsScreen displays scheduled meetings', (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          messagingRepositoryProvider.overrideWithValue(_FakeMessagingRepo()),
        ],
        child: const MaterialApp(home: MeetingsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Scheduled Meetings'), findsOneWidget);
    expect(find.text('Weekly Sync'), findsOneWidget);
  });
}
