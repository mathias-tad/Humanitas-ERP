import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/models/cancel_request_models.dart';
import 'package:humanitas_erp_mobile/features/invoicing/providers/invoicing_providers.dart';
import 'package:humanitas_erp_mobile/features/invoicing/repositories/invoicing_repository.dart';
import 'package:humanitas_erp_mobile/features/invoicing/screens/einvoice_cancel_requests_screen.dart';

Map<String, dynamic> requestJson(String requestedBy) => {
      'id': 'r1', 'number': 'CXR/2026/00001', 'state': 'pending', 'reason_code': 2, 'reason_label': 'Data entry mistake',
      'requested_by': requestedBy, 'requested_by_name': 'Almaz', 'created_at': '2026-12-31T10:00:00Z',
      'documents': [
        {'id': 'i1', 'name': 'INV/2026/00001', 'customer_name': 'Abebe', 'amount_total': '1150', 'currency': 'ETB'},
      ],
    };

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

class _FakeRepo implements InvoicingRepository {
  final String requestedBy;
  final decisions = <String>[];
  _FakeRepo(this.requestedBy);

  @override
  Future<List<CancelRequest>> cancelRequests({String? state}) async => [CancelRequest.fromJson(requestJson(requestedBy))];

  @override
  Future<Map<String, dynamic>> decideCancelRequest(String id, String action, {String? note}) async {
    decisions.add('$id:$action');
    return {'cancelled': ['INV/2026/00001'], 'failed': <dynamic>[], 'state': 'done'};
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

Widget _wrap(_FakeRepo repo, String me) => ProviderScope(
      overrides: [
        authProvider.overrideWith((_) => _StubAuthNotifier(AuthState(
              status: AuthStatus.authenticated,
              user: UserModel(id: me, email: 'user@example.com', fullName: 'Test User', role: 'employee'),
              permissions: const ['approve_einvoice_cancellations', 'cancel_einvoices'],
              enabledFeatures: const ['invoicing', 'einvoicing'],
            ))),
        invoicingRepositoryProvider.overrideWithValue(repo),
      ],
      child: MaterialApp(theme: AppTheme.lightTheme, home: const EinvoiceCancelRequestsScreen()),
    );

void main() {
  test('reads a cancellation request', () {
    final r = CancelRequest.fromJson(requestJson('u1'));
    expect(r.pending, isTrue);
    expect(r.stateLabel, 'Waiting for approval');
    expect(r.documents.single.amountTotal, 1150);
  });

  testWidgets('a second person approves', (tester) async {
    final repo = _FakeRepo('u-requester');
    await tester.pumpWidget(_wrap(repo, 'u-approver'));
    await tester.pumpAndSettle();
    expect(find.text('CXR/2026/00001'), findsOneWidget);
    await tester.tap(find.widgetWithText(FilledButton, 'Approve'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Approve').last);
    await tester.pumpAndSettle();
    expect(repo.decisions, ['r1:approve']);
  });

  testWidgets('the person who asked can only withdraw', (tester) async {
    final repo = _FakeRepo('u-me');
    await tester.pumpWidget(_wrap(repo, 'u-me'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Approve'), findsNothing);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Withdraw'));
    await tester.pumpAndSettle();
    expect(repo.decisions, ['r1:withdraw']);
  });
}
