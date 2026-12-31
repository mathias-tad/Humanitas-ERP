/// A request to cancel registered documents at MoR, approved by a second person (featureslist §39).
class CancelRequestDocument {
  final String id;
  final String name;
  final String? customerName;
  final double amountTotal;
  final String currency;

  const CancelRequestDocument({required this.id, required this.name, this.customerName, this.amountTotal = 0, this.currency = 'ETB'});

  factory CancelRequestDocument.fromJson(Map<String, dynamic> j) => CancelRequestDocument(
        id: '${j['id'] ?? ''}',
        name: '${j['name'] ?? ''}',
        customerName: j['customer_name'] as String?,
        amountTotal: double.tryParse('${j['amount_total'] ?? 0}') ?? 0,
        currency: (j['currency'] as String?) ?? 'ETB',
      );
}

class CancelRequest {
  final String id;
  final String number;
  final String state;
  final int reasonCode;
  final String? reasonLabel;
  final String? remark;
  final String? requestedBy;
  final String? requestedByName;
  final String? decidedByName;
  final String? decisionNote;
  final DateTime? createdAt;
  final List<CancelRequestDocument> documents;

  const CancelRequest({
    required this.id,
    required this.number,
    required this.state,
    required this.reasonCode,
    this.reasonLabel,
    this.remark,
    this.requestedBy,
    this.requestedByName,
    this.decidedByName,
    this.decisionNote,
    this.createdAt,
    this.documents = const [],
  });

  bool get pending => state == 'pending';

  String get stateLabel => switch (state) {
        'pending' => 'Waiting for approval',
        'approved' => 'Approved, sending',
        'done' => 'Cancelled at MoR',
        'partly_done' => 'Partly cancelled',
        'failed' => 'MoR did not cancel',
        'rejected' => 'Rejected',
        'withdrawn' => 'Withdrawn',
        _ => state,
      };

  factory CancelRequest.fromJson(Map<String, dynamic> j) => CancelRequest(
        id: '${j['id'] ?? ''}',
        number: '${j['number'] ?? ''}',
        state: '${j['state'] ?? 'pending'}',
        reasonCode: int.tryParse('${j['reason_code'] ?? 0}') ?? 0,
        reasonLabel: j['reason_label'] as String?,
        remark: j['remark'] as String?,
        requestedBy: j['requested_by'] as String?,
        requestedByName: j['requested_by_name'] as String?,
        decidedByName: j['decided_by_name'] as String?,
        decisionNote: j['decision_note'] as String?,
        createdAt: DateTime.tryParse('${j['created_at'] ?? ''}'),
        documents: [
          for (final d in (j['documents'] is List ? j['documents'] as List : const []))
            if (d is Map) CancelRequestDocument.fromJson(Map<String, dynamic>.from(d)),
        ],
      );
}
