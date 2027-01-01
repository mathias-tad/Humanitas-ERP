import 'package:flutter_test/flutter_test.dart';

import 'package:humanitas_erp_mobile/features/crm/models/crm_models.dart';

void main() {
  test('reads a customer row from GET /crm/customers', () {
    final c = CrmCustomer.fromJson({
      'id': 'c1', 'name': 'Acme Trading', 'contact_type': 'company', 'tin': '0000000001',
      'open_deals': 2, 'pipeline_value': '50000.50', 'activity_count': '5', 'last_activity_at': '2026-12-01T08:00:00.000Z',
    });
    expect(c.name, 'Acme Trading');
    expect(c.openDeals, 2);
    expect(c.pipelineValue, 50000.5);
    expect(c.activityCount, 5);
    expect(c.lastActivityAt, isNotNull);
  });

  test('reads feedback with a 0 score and the NPS summary', () {
    final f = CrmFeedback.fromJson({'id': 'f1', 'feedback_type': 'nps', 'score': 0, 'contact_name': 'Acme'});
    expect(f.score, 0);
    expect(f.feedbackType, 'nps');
    final s = CrmFeedbackSummary.fromJson({
      'byType': [{'type': 'nps', 'total': 4, 'avg_score': 7.5, 'promoters': 2, 'detractors': 1}],
      'overall': {'total': 4, 'avg_score': 7.5, 'nps': 25},
    });
    expect(s.total, 4);
    expect(s.nps, 25);
    expect(s.byType.single.promoters, 2);
    expect(CrmFeedbackSummary.fromJson({'overall': {'total': 0, 'nps': null}}).nps, isNull);
  });
}
