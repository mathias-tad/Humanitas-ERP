import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/providers/theme_provider.dart';
import 'core/routes/router.dart';
import 'core/services/call_push.dart';
import 'core/theme/app_theme.dart';
import 'features/inventory/widgets/sales_line_stock_sheet.dart';
import 'features/messaging/calls/call_layer.dart';
import 'features/voip/widgets/phone_action_slot.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  registerInventorySlots();
  registerVoipSlots();
  // Calls ring through push while the app is closed (needs the Firebase config files).
  try {
    FirebaseMessaging.onBackgroundMessage(firebaseBackgroundHandler);
  } catch (_) {}
  runApp(
    const ProviderScope(
      child: HumanitasApp(),
    ),
  );
}

class HumanitasApp extends ConsumerWidget {
  const HumanitasApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final router = ref.watch(routerProvider);
    final tenantTheme = ref.watch(tenantThemeProvider);

    return MaterialApp.router(
      title: 'Humanitas Mobile',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.buildLightTheme(
        primary: tenantTheme.primaryColor,
        onPrimary: tenantTheme.onPrimaryColor,
        radius: tenantTheme.radius,
      ),
      darkTheme: AppTheme.buildDarkTheme(
        primary: tenantTheme.primaryColor,
        onPrimary: tenantTheme.onPrimaryColor,
        radius: tenantTheme.radius,
      ),
      themeMode: ThemeMode.system,
      routerConfig: router,
      // Calls in chat ring on every screen.
      builder: (context, child) => CallLayer(child: child ?? const SizedBox.shrink()),
    );
  }
}
