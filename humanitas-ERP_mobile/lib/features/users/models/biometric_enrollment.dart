/// What an employee has registered on the biometric terminals, read from
/// GET /biometric-devices/users/:id/biometric-status (same rules as the web employee page).
class EnrollmentMethod {
  final String key;
  final String label;
  final bool enrolled;
  final String detail;

  const EnrollmentMethod({required this.key, required this.label, required this.enrolled, required this.detail});
}

int _count(Object? v) => v is num ? v.toInt() : int.tryParse(v?.toString() ?? '') ?? 0;

String _plural(int n, String one, String many) => '$n ${n == 1 ? one : many}';

List<EnrollmentMethod> enrollmentMethods(Map<String, dynamic>? status) {
  final s = status ?? const <String, dynamic>{};
  final summary = s['templatesSummary'] is Map ? Map<String, dynamic>.from(s['templatesSummary'] as Map) : <String, dynamic>{};
  final fingers = _count(summary['fingerprints']);
  final palms = _count(summary['palms']);
  final faces = _count(summary['faces']);
  final hasFinger = s['hasFingerprint'] == true;
  final hasPalm = s['hasPalm'] == true;
  final hasFace = s['hasFace'] == true;
  final card = s['cardNumber']?.toString();
  final hasCard = s['hasCard'] == true || (card != null && card.isNotEmpty);

  return [
    EnrollmentMethod(
      key: 'fingerprint',
      label: 'Fingerprint',
      enrolled: hasFinger || fingers > 0,
      detail: fingers > 0 ? _plural(fingers, 'finger registered', 'fingers registered') : (hasFinger ? 'Registered' : 'Not registered'),
    ),
    EnrollmentMethod(
      key: 'palm',
      label: 'Palm',
      enrolled: hasPalm || palms > 0,
      detail: palms > 0 ? _plural(palms, 'palm registered', 'palms registered') : (hasPalm ? 'Registered' : 'Not registered'),
    ),
    EnrollmentMethod(
      key: 'face',
      label: 'Face',
      enrolled: hasFace || faces > 0,
      detail: (hasFace || faces > 0) ? 'Registered' : 'Not registered',
    ),
    EnrollmentMethod(
      key: 'card',
      label: 'Card',
      enrolled: hasCard,
      detail: (card != null && card.isNotEmpty) ? 'Card $card' : (hasCard ? 'Registered' : 'No card'),
    ),
  ];
}

/// What of the employee's fingerprints, face and palm one terminal holds
/// (biometric-status deviceRegistrations[].templates); null when nothing was sent to it.
String? terminalTemplatesLine(dynamic templates) {
  if (templates is! Map) return null;
  int n(String k) => (templates[k] is num) ? (templates[k] as num).toInt() : int.tryParse('${templates[k] ?? 0}') ?? 0;
  final loaded = n('loaded');
  final waiting = n('waiting');
  final failed = n('failed') + n('skipped');
  if (loaded + waiting + failed == 0) return null;
  final parts = <String>[
    if (loaded > 0) '$loaded loaded',
    if (waiting > 0) '$waiting on the way',
    if (failed > 0) '$failed to enroll on this terminal',
  ];
  return 'Fingerprint / face / palm: ${parts.join(', ')}';
}
