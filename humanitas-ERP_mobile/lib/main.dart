import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'core/routes/router.dart';
import 'core/theme/app_theme.dart';
import 'features/inventory/widgets/sales_line_stock_sheet.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  registerInventorySlots();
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

    return MaterialApp.router(
      title: 'Humanitas Mobile',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.lightTheme,
      darkTheme: AppTheme.darkTheme,
      themeMode: ThemeMode.system,
      routerConfig: router,
    );
  }
}
