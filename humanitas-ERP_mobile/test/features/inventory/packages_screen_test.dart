import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/core/providers/auth_provider.dart';
import 'package:humanitas_erp_mobile/features/auth/providers/auth_state.dart';
import 'package:humanitas_erp_mobile/features/auth/repositories/auth_repository.dart';
import 'package:humanitas_erp_mobile/features/inventory/models/package_models.dart';
import 'package:humanitas_erp_mobile/features/inventory/providers/package_providers.dart';
import 'package:humanitas_erp_mobile/features/inventory/screens/packages_screen.dart';

class _FakeAuthRepository implements AuthRepository {
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(AuthState initial) : super(_FakeAuthRepository()) {
    state = initial;
  }

  @override
  Future<void> checkAuthStatus() async {}
}

AuthState _inventoryAuth() => AuthState(
      status: AuthStatus.authenticated,
      enabledFeatures: const ['inventory'],
      permissions: const ['view_packages', 'edit_packages'],
    );

Widget _buildApp({required List<Override> overrides}) {
  return ProviderScope(
    overrides: [
      authProvider.overrideWith((_) => _TestAuthNotifier(_inventoryAuth())),
      ...overrides,
    ],
    child: const MaterialApp(home: PackagesScreen()),
  );
}

void main() {
  final samplePackages = [
    const PackageRow(
      id: 'pkg-1',
      name: 'PAL-001',
      packageType: 'pallet',
      locationId: 'loc-1',
      locationCode: 'WH/A1',
      warehouseName: 'Main Warehouse',
      productCount: 2,
      quantity: 10,
    ),
    const PackageRow(
      id: 'pkg-2',
      name: 'BOX-002',
      packageType: 'box',
    ),
  ];

  const sampleDetail = PackageDetail(
    row: PackageRow(
      id: 'pkg-1',
      name: 'PAL-001',
      packageType: 'pallet',
      locationId: 'loc-1',
      locationCode: 'WH/A1',
      warehouseName: 'Main Warehouse',
      productCount: 1,
      quantity: 5,
    ),
    state: 'packed',
    contents: [
      PackageContent(
        productName: 'Industrial Bolt',
        lotName: 'LOT-42',
        locationCode: 'WH/A1',
        quantity: 5,
      ),
    ],
  );

  testWidgets('PackagesScreen renders package list items', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      packageListProvider.overrideWith((ref, search) async => samplePackages),
    ]));
    await tester.pumpAndSettle();

    expect(find.text('PAL-001'), findsOneWidget);
    expect(find.text('BOX-002'), findsOneWidget);
    expect(find.textContaining('Pallet · WH/A1'), findsOneWidget);
    expect(find.text('Box · Empty'), findsOneWidget);
  });

  testWidgets('PackagesScreen renders empty state when no packages exist', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      packageListProvider.overrideWith((ref, search) async => const []),
    ]));
    await tester.pumpAndSettle();

    expect(find.text('No packages found.'), findsOneWidget);
  });

  testWidgets('PackagesScreen renders error state on failure', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      packageListProvider.overrideWith((ref, search) async => throw Exception('Network timeout')),
    ]));
    await tester.pumpAndSettle();

    expect(find.textContaining('Network timeout'), findsOneWidget);
    expect(find.text('Try again'), findsOneWidget);
  });

  testWidgets('Tapping a package opens PackageDetailScreen', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      packageListProvider.overrideWith((ref, search) async => samplePackages),
      packageDetailProvider.overrideWith((ref, id) async => sampleDetail),
    ]));
    await tester.pumpAndSettle();

    await tester.tap(find.text('PAL-001'));
    await tester.pumpAndSettle();

    expect(find.byType(PackageDetailScreen), findsOneWidget);
    expect(find.text('Industrial Bolt'), findsOneWidget);
    expect(find.text('Move'), findsOneWidget);
    expect(find.text('Unpack'), findsOneWidget);
  });

  testWidgets('Every IconButton on PackagesScreen has a tooltip', (tester) async {
    await tester.pumpWidget(_buildApp(overrides: [
      packageListProvider.overrideWith((ref, search) async => samplePackages),
    ]));
    await tester.pumpAndSettle();

    final buttons = tester.widgetList<IconButton>(find.byType(IconButton));
    expect(buttons, isNotEmpty);
    for (final btn in buttons) {
      expect(btn.tooltip, isNotNull);
      expect(btn.tooltip!.trim(), isNotEmpty);
    }
  });
}
