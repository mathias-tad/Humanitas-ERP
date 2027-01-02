import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/features/pos/widgets/pos_mor_pending.dart';
import 'package:humanitas_erp_mobile/features/pos/models/pos_models.dart';
import 'package:humanitas_erp_mobile/features/pos/providers/pos_providers.dart';
import 'package:humanitas_erp_mobile/features/pos/screens/pos_terminal_screen.dart';
import 'package:humanitas_erp_mobile/features/products/providers/products_providers.dart';
import 'package:humanitas_erp_mobile/features/products/models/product_models.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';

void main() {
  group('PosTerminalScreen', () {
    testWidgets('renders loading state', (tester) async {
      final completer = Completer<PosSession?>();

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => _MockAuthNotifier()),
            currentSessionProvider.overrideWith((ref) => completer.future),
          ],
          child: const MaterialApp(
            home: PosTerminalScreen(),
          ),
        ),
      );

      await tester.pump();

      expect(find.byType(CircularProgressIndicator), findsOneWidget);

      completer.complete(null);
    });

    testWidgets('renders no session view when session is null', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => _MockAuthNotifier()),
            currentSessionProvider.overrideWith((ref) => Future.value(null)),
          ],
          child: const MaterialApp(
            home: PosTerminalScreen(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('No active POS session'), findsOneWidget);
      expect(find.text('Open Register'), findsOneWidget);
    });

    testWidgets('renders access denied when no permission', (tester) async {
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => _MockAuthNotifier(grantPermission: false)),
            currentSessionProvider.overrideWith((ref) => Future.value(null)),
          ],
          child: const MaterialApp(
            home: PosTerminalScreen(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('Access denied'), findsOneWidget);
    });

    testWidgets('renders terminal view when session is opened', (tester) async {
      final mockSession = PosSession(
        id: 's1',
        configId: 'cfg1',
        configName: 'Test POS',
        userId: 'u1',
        userName: 'Test User',
        state: 'opened',
        openedAt: DateTime.now().toIso8601String(),
      );

      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            authProvider.overrideWith((ref) => _MockAuthNotifier()),
            currentSessionProvider.overrideWith((ref) => Future.value(mockSession)),
            posCategoriesProvider.overrideWith((ref) => Future.value([])),
            posMorPendingProvider.overrideWith((ref, sessionId) => Future.value(const PosMorPending())),
            productListProvider.overrideWith((ref, query) => Future.value(
              ProductPage(items: [], total: 0, page: 1, limit: 50),
            )),
          ],
          child: const MaterialApp(
            home: PosTerminalScreen(),
          ),
        ),
      );

      await tester.pumpAndSettle();

      expect(find.text('POS - Test POS'), findsOneWidget);
    });
  });
}

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _MockAuthNotifier extends AuthNotifier {
  _MockAuthNotifier({bool grantPermission = true, bool grantModule = true})
      : super(_FakeAuthRepository()) {
    state = AuthState(
      status: AuthStatus.authenticated,
      permissions: grantPermission
          ? const ['view_pos', 'view_pos_orders', 'create_pos_orders', 'edit_pos_orders']
          : const [],
      enabledFeatures: grantModule ? const ['pos'] : const [],
    );
  }

  @override
  Future<void> checkAuthStatus() async {}
}
