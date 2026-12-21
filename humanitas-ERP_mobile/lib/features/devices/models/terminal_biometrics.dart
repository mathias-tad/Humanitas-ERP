/// What a biometric terminal can store: fingerprint, face and/or palm.
/// Terminals report it (bio_support.types: ZKTeco biodata types 1 fingerprint, 2/9 face, 6/8 palm);
/// an administrator can choose it instead (bio_kinds). A terminal only gets what it takes.
const biometricKinds = ['fingerprint', 'face', 'palm'];

const _kindTypes = {
  'fingerprint': [1],
  'face': [2, 9],
  'palm': [6, 8],
};

/// The kinds the terminal reports it can store; null while it has not said.
List<String>? reportedBioKinds(List<int>? types) {
  if (types == null) return null;
  return biometricKinds.where((k) => _kindTypes[k]!.any(types.contains)).toList();
}

/// What the terminal takes: the administrator's choice, else what it reports; null = not known yet.
List<String>? terminalBioKinds(List<int>? types, List<String>? chosen) {
  if (chosen != null) return biometricKinds.where(chosen.contains).toList();
  return reportedBioKinds(types);
}

/// "Fingerprint, face and palm"; null when not known.
String? bioKindsLabel(List<String>? kinds) {
  if (kinds == null) return null;
  if (kinds.isEmpty) return 'No fingerprint, face or palm';
  final text = kinds.length > 1
      ? '${kinds.sublist(0, kinds.length - 1).join(', ')} and ${kinds.last}'
      : kinds.first;
  return '${text[0].toUpperCase()}${text.substring(1)}';
}

/// The device card line: "Takes fingerprint and face".
String terminalTakesText(List<int>? types, List<String>? chosen) {
  final kinds = terminalBioKinds(types, chosen);
  if (kinds == null) return 'Biometrics not reported yet';
  final label = bioKindsLabel(kinds)!;
  final text = kinds.isEmpty ? label : 'Takes ${label[0].toLowerCase()}${label.substring(1)}';
  return chosen != null ? '$text (set by an administrator)' : text;
}
