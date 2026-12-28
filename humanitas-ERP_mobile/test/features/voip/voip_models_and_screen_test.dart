import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:humanitas_erp_mobile/core/models/user_model.dart';
import 'package:humanitas_erp_mobile/core/api/api_client.dart';
import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/core/theme/app_theme.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/voip/models/voip_models.dart';
import 'package:humanitas_erp_mobile/features/voip/providers/voip_providers.dart';
import 'package:humanitas_erp_mobile/features/voip/repositories/voip_repository.dart';
import 'package:humanitas_erp_mobile/features/voip/screens/voip_calls_screen.dart';
import 'package:shared_preferences/shared_preferences.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _FakeApiClient implements ApiClient {
  @override
  dynamic noSuchMethod(Invocation invocation) => null;
}

class _StubAuthNotifier extends AuthNotifier {
  _StubAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }
}

class _FakeVoipRepository extends VoipRepository {
  final VoipPage page;
  int loggedCount = 0;

  _FakeVoipRepository(this.page) : super(_FakeApiClient());

  @override
  Future<VoipPage> listCalls({
    String direction = '',
    String status = '',
    String search = '',
    int page = 1,
    int limit = 40,
  }) async =>
      this.page;

  @override
  Future<VoipCall> logCall(Map<String, dynamic> payload) async {
    loggedCount++;
    return VoipCall.fromJson({'id': 'c-$loggedCount', ...payload});
  }
}

AuthState _auth(List<String> permissions) => AuthState(
      status: AuthStatus.authenticated,
      user: UserModel(
        id: 'u1',
        email: 'user@example.com',
        fullName: 'Agent',
        role: 'employee',
      ),
      permissions: permissions,
      enabledFeatures: const ['voip', 'contacts'],
    );

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  test('normalizes Ethiopian phone numbers and maps Phone Companion payload', () {
    expect(normalizeEthiopianPhone('0911000000'), '+251911000000');
    expect(normalizeEthiopianPhone('251911000000'), '+251911000000');

    final entry = PhoneCompanionCallEntry(
      phoneNumber: '0911000000',
      direction: 'inbound',
      durationSeconds: 45,
      missed: false,
      timestamp: DateTime.utc(2026, 12, 27, 10, 0),
      clientRef: 'mob-1',
    );
    final payload = entry.toApiPayload();
    expect(payload['from_number'], '+251911000000');
    expect(payload['channel'], 'cellular_call');
    expect(payload['status'], 'answered');
    expect(payload['client_ref'], 'mob-1');
  });

  test('queues calls offline and flushes them when online', () async {
    final repo = _FakeVoipRepository(const VoipPage(items: [], page: 1, limit: 40, total: 0));
    await repo.queueOfflineCall({'to_number': '+251911000000', 'direction': 'outbound'});
    expect(await repo.offlineQueueCount(), 1);

    final uploaded = await repo.flushOfflineCalls();
    expect(uploaded, 1);
    expect(await repo.offlineQueueCount(), 0);
  });

  testWidgets('VoipCallsScreen renders calls and checks permission', (tester) async {
    final repo = _FakeVoipRepository(
      VoipPage(
        items: [
          VoipCall(
            id: 'c1',
            direction: 'outbound',
            toNumber: '+251911000000',
            contactName: 'Abebe',
            channel: 'voip',
            status: 'answered',
            durationSeconds: 60,
          ),
        ],
        page: 1,
        limit: 40,
        total: 1,
      ),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const ['view_calls', 'create_calls']))),
          voipRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const VoipCallsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('VoIP & Calls'), findsOneWidget);
    expect(find.text('Abebe'), findsOneWidget);
  });

  testWidgets('VoipCallsScreen denies access without view_calls permission', (tester) async {
    final repo = _FakeVoipRepository(const VoipPage(items: [], page: 1, limit: 40, total: 0));
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith((_) => _StubAuthNotifier(_auth(const []))),
          voipRepositoryProvider.overrideWithValue(repo),
        ],
        child: MaterialApp(theme: AppTheme.lightTheme, home: const VoipCallsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Access denied'), findsOneWidget);
  });
}
