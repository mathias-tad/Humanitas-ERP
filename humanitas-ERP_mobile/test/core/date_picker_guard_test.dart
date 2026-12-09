import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// AGENTS.md rule 24.31: every date field uses showAppDatePicker, which shows both calendars and
/// opens in the person's calendar. A plain showDatePicker call fails here.
void main() {
  test('date fields use showAppDatePicker (both calendars), never showDatePicker', () {
    final call = RegExp(r'(?<![A-Za-z0-9_])showDatePicker\(');
    final files = Directory('lib').listSync(recursive: true).whereType<File>().where((f) => f.path.endsWith('.dart')).toList();
    final offenders = [
      for (final f in files)
        if (!f.path.replaceAll(r'\', '/').endsWith('core/widgets/dual_date_picker.dart') && call.hasMatch(f.readAsStringSync())) f.path,
    ];
    expect(files.length, greaterThan(20));
    expect(offenders, isEmpty);
  });
}
