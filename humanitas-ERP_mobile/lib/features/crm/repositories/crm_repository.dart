import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/crm_models.dart';

/// A failed CRM API call, with the server's message when it sent one.
class CrmApiException implements Exception {
  final String message;
  final int? statusCode;

  const CrmApiException(this.message, {this.statusCode});

  @override
  String toString() => message;
}

/// CRM API (tenant backend, /crm). Errors are thrown so screens can show them.
class CrmRepository {
  final ApiClient _apiClient;

  CrmRepository(this._apiClient);

  Dio get _dio => _apiClient.dio;

  Future<T> _call<T>(Future<T> Function() run, String fallback) async {
    try {
      return await run();
    } on DioException catch (e) {
      final data = e.response?.data;
      var message = fallback;
      if (data is Map && data['message'] != null) {
        final m = data['message'];
        message = m is List ? m.join('\n') : m.toString();
      } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
        message = 'No connection to the server. Check your internet and try again.';
      }
      throw CrmApiException(message, statusCode: e.response?.statusCode);
    }
  }

  Map<String, dynamic> _map(dynamic data) => data is Map<String, dynamic> ? data : <String, dynamic>{};

  List<Map<String, dynamic>> _list(dynamic data) => data is List ? data.whereType<Map<String, dynamic>>().toList() : const [];

  // ── Leads ─────────────────────────────────────────────────────────────────
  Future<CrmPage<Lead>> leads(LeadQuery query, {int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/crm/leads', queryParameters: query.toParams(page, limit));
        return CrmPage.fromJson(_map(res.data), Lead.fromJson);
      }, 'Could not load leads');

  Future<Lead> lead(String id) => _call(() async {
        final res = await _dio.get('/crm/leads/$id');
        return Lead.fromJson(_map(res.data));
      }, 'Could not load the lead');

  Future<Lead> createLead(Map<String, dynamic> body) => _call(() async {
        final res = await _dio.post('/crm/leads', data: body);
        return Lead.fromJson(_map(res.data));
      }, 'Could not create the lead');

  Future<Lead> updateLead(String id, Map<String, dynamic> body) => _call(() async {
        final res = await _dio.patch('/crm/leads/$id', data: body);
        return Lead.fromJson(_map(res.data));
      }, 'Could not save the lead');

  Future<Lead> loseLead(String id, {required String reasonId, String note = ''}) => _call(() async {
        final res = await _dio.post('/crm/leads/$id/lose', data: {'lost_reason_id': reasonId, 'note': note.trim().isEmpty ? null : note.trim()});
        return Lead.fromJson(_map(res.data));
      }, 'Could not mark the lead as lost');

  /// Converts into a customer contact (an existing one, or a new one from the lead) and, unless told not to, a deal.
  Future<Lead> convertLead(String id, {String? contactId, bool createDeal = true, String dealName = '', double? expectedRevenue, String? expectedCloseDate}) =>
      _call(() async {
        final res = await _dio.post('/crm/leads/$id/convert', data: {
          'contact_id': ?contactId,
          'create_opportunity': createDeal,
          if (createDeal && dealName.trim().isNotEmpty) 'opportunity_name': dealName.trim(),
          if (createDeal && expectedRevenue != null) 'expected_revenue': expectedRevenue,
          if (createDeal && expectedCloseDate != null) 'expected_close_date': expectedCloseDate,
        });
        return Lead.fromJson(_map(res.data));
      }, 'Could not convert the lead');

  Future<void> archiveLead(String id) => _call(() async {
        await _dio.delete('/crm/leads/$id');
      }, 'Could not archive the lead');

  Future<void> restoreLead(String id) => _call(() async {
        await _dio.post('/crm/leads/$id/restore');
      }, 'Could not restore the lead');

  // ── Deals ─────────────────────────────────────────────────────────────────
  Future<CrmPage<Deal>> deals(DealQuery query, {int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/crm/opportunities', queryParameters: query.toParams(page, limit));
        return CrmPage.fromJson(_map(res.data), Deal.fromJson);
      }, 'Could not load deals');

  Future<Deal> deal(String id) => _call(() async {
        final res = await _dio.get('/crm/opportunities/$id');
        return Deal.fromJson(_map(res.data));
      }, 'Could not load the deal');

  Future<Deal> createDeal(Map<String, dynamic> body) => _call(() async {
        final res = await _dio.post('/crm/opportunities', data: body);
        return Deal.fromJson(_map(res.data));
      }, 'Could not create the deal');

  Future<Deal> updateDeal(String id, Map<String, dynamic> body) => _call(() async {
        final res = await _dio.patch('/crm/opportunities/$id', data: body);
        return Deal.fromJson(_map(res.data));
      }, 'Could not save the deal');

  Future<Deal> moveStage(String id, String stageId) => _call(() async {
        final res = await _dio.post('/crm/opportunities/$id/stage', data: {'stage_id': stageId});
        return Deal.fromJson(_map(res.data));
      }, 'Could not move the deal');

  Future<Deal> markWon(String id) => _call(() async {
        final res = await _dio.post('/crm/opportunities/$id/won');
        return Deal.fromJson(_map(res.data));
      }, 'Could not mark the deal as won');

  Future<Deal> loseDeal(String id, {required String reasonId, String note = ''}) => _call(() async {
        final res = await _dio.post('/crm/opportunities/$id/lose', data: {'lost_reason_id': reasonId, 'note': note.trim().isEmpty ? null : note.trim()});
        return Deal.fromJson(_map(res.data));
      }, 'Could not mark the deal as lost');

  Future<Deal> reopenDeal(String id) => _call(() async {
        final res = await _dio.post('/crm/opportunities/$id/reopen');
        return Deal.fromJson(_map(res.data));
      }, 'Could not reopen the deal');

  // ── CRM ↔ Sales bridge (featureslist §28) ─────────────────────────────────
  Future<LinkedOrder> createQuotation(String dealId) => _call(() async {
        final res = await _dio.post('/crm-sales/opportunities/$dealId/quote');
        return LinkedOrder.fromJson(_map(res.data));
      }, 'Could not create the quotation');

  Future<LinkedOrder?> linkedOrder(String dealId) => _call<LinkedOrder?>(() async {
        final res = await _dio.get('/crm-sales/opportunities/$dealId/order');
        // No quotation yet: the API answers null.
        final m = _map(res.data);
        return m['order_id'] == null ? null : LinkedOrder.fromJson(m);
      }, 'Could not load the linked order').then<LinkedOrder?>((v) => v).catchError((_) => null);

  Future<LinkedOpportunity?> linkedOpportunity(String orderId) => _call<LinkedOpportunity?>(() async {
        final res = await _dio.get('/crm-sales/orders/$orderId/opportunity');
        final m = _map(res.data);
        return m['opportunity_id'] == null ? null : LinkedOpportunity.fromJson(m);
      }, 'Could not load the linked opportunity').then<LinkedOpportunity?>((v) => v).catchError((_) => null);

  Future<List<QuotationTracking>> opportunityQuotations(String dealId) => _call(() async {
        final res = await _dio.get('/crm-sales/opportunities/$dealId/quotations');
        return _list(res.data).map(QuotationTracking.fromJson).toList();
      }, 'Could not load quotations');

  Future<void> syncDealValue(String dealId) => _call(() async {
        await _dio.post('/crm-sales/opportunities/$dealId/sync-value');
      }, 'Could not sync the deal value');

  Future<PurchaseHistoryData> customerPurchaseHistory(String customerId, {int page = 1, int limit = 20}) => _call(() async {
        final res = await _dio.get('/crm-sales/customers/$customerId/purchase-history', queryParameters: {'page': page, 'limit': limit});
        return PurchaseHistoryData.fromJson(_map(res.data));
      }, 'Could not load purchase history');

  // ── Activities ────────────────────────────────────────────────────────────
  Future<CrmPage<CrmActivity>> activities(ActivityQuery query, {int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/crm/activities', queryParameters: query.toParams(page, limit));
        return CrmPage.fromJson(_map(res.data), CrmActivity.fromJson);
      }, 'Could not load activities');

  Future<ActivitySummary> activitySummary() => _call(() async {
        final res = await _dio.get('/crm/activities/summary');
        return ActivitySummary.fromJson(_map(res.data));
      }, 'Could not load your activities');

  Future<void> saveActivity(Map<String, dynamic> body, {String? id}) => _call(() async {
        if (id == null) {
          await _dio.post('/crm/activities', data: body);
        } else {
          await _dio.patch('/crm/activities/$id', data: body);
        }
      }, 'Could not save the activity');

  Future<void> completeActivity(String id, {String outcome = ''}) => _call(() async {
        await _dio.post('/crm/activities/$id/done', data: {'outcome': outcome.trim().isEmpty ? null : outcome.trim()});
      }, 'Could not mark it done');

  Future<void> removeActivity(String id) => _call(() async {
        await _dio.delete('/crm/activities/$id');
      }, 'Could not remove the activity');

  // ── Follow-ups ────────────────────────────────────────────────────────────
  String _followUps(String target, String id) => '/crm/${target == 'lead' ? 'leads' : 'opportunities'}/$id/follow-ups';

  /// [target] is 'lead' or 'opportunity'.
  Future<FollowUpPage> followUps(String target, String id, {String? before}) => _call(() async {
        final res = await _dio.get(_followUps(target, id), queryParameters: {'limit': 30, 'before': ?before});
        return FollowUpPage.fromJson(_map(res.data));
      }, 'Could not load the follow-ups');

  /// Logs a contact that already happened (and optionally plans the next step); returns its number (1st, 2nd…).
  Future<int?> logFollowUp(String target, String id, Map<String, dynamic> body) => _call(() async {
        final res = await _dio.post(_followUps(target, id), data: body);
        final seq = _map(res.data)['sequence'];
        return seq is num ? seq.toInt() : null;
      }, 'Could not log the follow-up');

  // ── Set-up ────────────────────────────────────────────────────────────────
  Future<List<Pipeline>> pipelines() => _call(() async {
        final res = await _dio.get('/crm/setup/pipelines');
        return _list(res.data).map(Pipeline.fromJson).toList();
      }, 'Could not load the pipelines');

  Future<List<CrmListItem>> sources() => _call(() async {
        final res = await _dio.get('/crm/setup/sources');
        return _list(res.data).map(CrmListItem.fromJson).toList();
      }, 'Could not load the lead sources');

  Future<List<CrmListItem>> lostReasons() => _call(() async {
        final res = await _dio.get('/crm/setup/lost-reasons');
        return _list(res.data).map(CrmListItem.fromJson).toList();
      }, 'Could not load the lost reasons');

  // ── Customers (enriched) ──────────────────────────────────────────────────
  Future<CrmPage<CrmCustomer>> customers(CustomerQuery query, {int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/crm/customers', queryParameters: query.toParams(page, limit));
        final m = _map(res.data);
        final items = _list(m['items'] ?? res.data);
        final meta = m['meta'] is Map<String, dynamic> ? m['meta'] as Map<String, dynamic> : m;
        return CrmPage(
          items: items.map(CrmCustomer.fromJson).toList(),
          page: (meta['page'] as num?)?.toInt() ?? page,
          limit: (meta['limit'] as num?)?.toInt() ?? limit,
          total: (meta['total'] ?? m['total'] as num?)?.toInt() ?? items.length,
        );
      }, 'Could not load customers');

  Future<CrmCustomerDetail> customer(String id) => _call(() async {
        final res = await _dio.get('/crm/customers/$id');
        return CrmCustomerDetail.fromJson(_map(res.data));
      }, 'Could not load the customer');

  Future<void> addRelatedCompany(String contactId, {required String relatedContactId, String? relationship, String? notes}) =>
      _call(() async {
        await _dio.post('/crm/customers/$contactId/related', data: {
          'related_contact_id': relatedContactId,
          'relationship': relationship ?? 'related',
          if (notes != null && notes.isNotEmpty) 'notes': notes,
        });
      }, 'Could not add the related company');

  Future<void> removeRelatedCompany(String id) => _call(() async {
        await _dio.delete('/crm/customers/related/$id');
      }, 'Could not remove the related company');

  Future<Map<String, dynamic>> mergeCustomers({required String keepId, required String mergeId}) => _call(() async {
        final res = await _dio.post('/crm/customers/merge', data: {'keep_id': keepId, 'merge_id': mergeId});
        return _map(res.data);
      }, 'Could not merge the customers');

  // ── Feedback ─────────────────────────────────────────────────────────────
  Future<CrmPage<CrmFeedback>> feedback({String? feedbackType, String? contactId, String? from, String? to, int page = 1, int limit = 40}) =>
      _call(() async {
        final res = await _dio.get('/crm/feedback', queryParameters: {
          'page': page, 'limit': limit,
          if (feedbackType != null) 'feedback_type': feedbackType,
          if (contactId != null) 'contact_id': contactId,
          if (from != null) 'from': from,
          if (to != null) 'to': to,
        });
        final m = _map(res.data);
        final items = _list(m['items'] ?? res.data);
        final meta = m;
        return CrmPage(
          items: items.map(CrmFeedback.fromJson).toList(),
          page: (meta['page'] as num?)?.toInt() ?? page,
          limit: (meta['limit'] as num?)?.toInt() ?? limit,
          total: (meta['total'] as num?)?.toInt() ?? items.length,
        );
      }, 'Could not load feedback');

  Future<CrmFeedbackSummary> feedbackSummary({String? from, String? to}) => _call(() async {
        final res = await _dio.get('/crm/feedback/summary', queryParameters: {
          if (from != null) 'from': from,
          if (to != null) 'to': to,
        });
        return CrmFeedbackSummary.fromJson(_map(res.data));
      }, 'Could not load feedback summary');

  Future<void> submitFeedback({
    String? contactId,
    String? complaintId,
    String? feedbackType,
    int? score,
    String? comment,
    String? submittedByName,
    String? submittedByEmail,
  }) =>
      _call(() async {
        await _dio.post('/crm/feedback', data: {
          'contact_id': ?contactId,
          'complaint_id': ?complaintId,
          'feedback_type': feedbackType ?? 'general',
          if (score != null) 'score': score,
          if (comment != null && comment.isNotEmpty) 'comment': comment,
          if (submittedByName != null && submittedByName.isNotEmpty) 'submitted_by_name': submittedByName,
          if (submittedByEmail != null && submittedByEmail.isNotEmpty) 'submitted_by_email': submittedByEmail,
        });
      }, 'Could not submit feedback');

  Future<void> deleteFeedback(String id) => _call(() async {
        await _dio.delete('/crm/feedback/$id');
      }, 'Could not delete feedback');

  // ── Complaints ────────────────────────────────────────────────────────────
  Future<CrmPage<CrmComplaint>> complaints({String? status, String? priority, String? q, String? requestType, int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/crm/complaints', queryParameters: {
          'page': page, 'limit': limit,
          if (status != null) 'status': status,
          if (priority != null) 'priority': priority,
          if (q != null && q.isNotEmpty) 'q': q,
          if (requestType != null) 'request_type': requestType,
        });
        return CrmPage.fromJson(_map(res.data), CrmComplaint.fromJson);
      }, 'Could not load complaints');

  Future<CrmComplaintSummary> complaintSummary({String? requestType}) => _call(() async {
        final res = await _dio.get('/crm/complaints/summary', queryParameters: {
          if (requestType != null) 'request_type': requestType,
        });
        return CrmComplaintSummary.fromJson(_map(res.data));
      }, 'Could not load complaint summary');

  Future<CrmComplaint> complaint(String id) => _call(() async {
        final res = await _dio.get('/crm/complaints/$id');
        return CrmComplaint.fromJson(_map(res.data));
      }, 'Could not load the complaint');

  Future<CrmComplaint> createComplaint(Map<String, dynamic> body) => _call(() async {
        final res = await _dio.post('/crm/complaints', data: body);
        return CrmComplaint.fromJson(_map(res.data));
      }, 'Could not create the complaint');

  Future<CrmComplaint> updateComplaint(String id, Map<String, dynamic> body) => _call(() async {
        final res = await _dio.patch('/crm/complaints/$id', data: body);
        return CrmComplaint.fromJson(_map(res.data));
      }, 'Could not update the complaint');

  Future<void> resolveComplaint(String id, {String? resolutionNotes}) => _call(() async {
        await _dio.post('/crm/complaints/$id/resolve', data: {'resolution_notes': resolutionNotes});
      }, 'Could not resolve the complaint');

  Future<void> closeComplaint(String id) => _call(() async {
        await _dio.post('/crm/complaints/$id/close');
      }, 'Could not close the complaint');

  Future<void> reopenComplaint(String id) => _call(() async {
        await _dio.post('/crm/complaints/$id/reopen');
      }, 'Could not reopen the complaint');

  Future<void> rateComplaint(String id, {required int rating, String? comment}) => _call(() async {
        await _dio.post('/crm/complaints/$id/rate', data: {'rating': rating, 'comment': comment});
      }, 'Could not submit the rating');

  // ── Teams ─────────────────────────────────────────────────────────────────
  Future<List<CrmTeam>> teams() => _call(() async {
        final res = await _dio.get('/crm/teams');
        return _list(res.data).map(CrmTeam.fromJson).toList();
      }, 'Could not load teams');

  // ── Reports / Dashboard ──────────────────────────────────────────────────
  Future<CrmDashboardData> dashboard() => _call(() async {
        final res = await _dio.get('/crm/reports/dashboard');
        return CrmDashboardData.fromJson(_map(res.data));
      }, 'Could not load the CRM dashboard');

  Future<TeamPerformanceData> teamPerformance({String? from, String? to}) => _call(() async {
        final res = await _dio.get('/crm/reports/team-performance', queryParameters: {if (from != null) 'from': from, if (to != null) 'to': to});
        return TeamPerformanceData.fromJson(_map(res.data));
      }, 'Could not load team performance');

  Future<CustomerActivityData> customerActivity({String? from, String? to}) => _call(() async {
        final res = await _dio.get('/crm/reports/customer-activity', queryParameters: {if (from != null) 'from': from, if (to != null) 'to': to});
        return CustomerActivityData.fromJson(_map(res.data));
      }, 'Could not load customer activity');

  Future<RevenueForecastData> revenueForecast({String? from, String? to}) => _call(() async {
        final res = await _dio.get('/crm/reports/forecast', queryParameters: {if (from != null) 'from': from, if (to != null) 'to': to});
        return RevenueForecastData.fromJson(_map(res.data));
      }, 'Could not load revenue forecast');

  Future<List<RottingDeal>> rottingDeals({int daysThreshold = 14}) => _call(() async {
        final res = await _dio.get('/crm/reports/rotting-deals', queryParameters: {'days_threshold': daysThreshold});
        return _list(res.data).map(RottingDeal.fromJson).toList();
      }, 'Could not load rotting deals');

  Future<CohortData> cohortReport({String? from, String? to, String granularity = 'month'}) => _call(() async {
        final res = await _dio.get('/crm/reports/cohort', queryParameters: {if (from != null) 'from': from, if (to != null) 'to': to, 'granularity': granularity});
        return CohortData.fromJson(_map(res.data));
      }, 'Could not load cohort report');

  // ── Duplicate Detection (CRM 6) ─────────────────────────────────────────
  Future<List<DuplicateMatch>> findDuplicates(String contactId) => _call(() async {
        final res = await _dio.get('/crm/customers/duplicates/$contactId');
        return _list(res.data).map(DuplicateMatch.fromJson).toList();
      }, 'Could not check for duplicates');

  Future<void> mergeContacts({required String keepId, required String mergeId}) => _call(() async {
        await _dio.post('/crm/customers/merge', data: {'keep_id': keepId, 'merge_id': mergeId});
      }, 'Could not merge contacts');

  // ── Company Hierarchy (CRM 6) ───────────────────────────────────────────
  Future<HierarchyNode> contactHierarchy(String contactId) => _call(() async {
        final res = await _dio.get('/crm/customers/hierarchy/$contactId');
        return HierarchyNode.fromJson(_map(res.data));
      }, 'Could not load hierarchy');

  Future<List<HierarchyNode>> contactChildren(String parentId) => _call(() async {
        final res = await _dio.get('/crm/customers/children/$parentId');
        return _list(res.data).map(HierarchyNode.fromJson).toList();
      }, 'Could not load subsidiaries');

  // ── Health Scores (CRM 6) ───────────────────────────────────────────────
  Future<CrmPage<HealthScore>> healthScores({String? riskLevel, int page = 1, int limit = 40}) => _call(() async {
        final res = await _dio.get('/crm/customers/health-scores', queryParameters: {
          'page': page, 'limit': limit,
          if (riskLevel != null) 'risk_level': riskLevel,
        });
        return CrmPage.fromJson(_map(res.data), HealthScore.fromJson);
      }, 'Could not load health scores');

  Future<HealthScore?> healthScore(String contactId) => _call<HealthScore?>(() async {
        final res = await _dio.get('/crm/customers/health-scores/$contactId');
        final m = _map(res.data);
        return m['id'] == null ? null : HealthScore.fromJson(m);
      }, 'Could not load health score').then<HealthScore?>((v) => v).catchError((_) => null);

  Future<HealthScore> calculateHealthScore(String contactId) => _call(() async {
        final res = await _dio.post('/crm/customers/health-scores/$contactId/calculate');
        return HealthScore.fromJson(_map(res.data));
      }, 'Could not calculate health score');

  // ── Click-to-Call & SMS (CRM 6) ─────────────────────────────────────────
  Future<void> sendSms(String contactId, {required String message, String? toNumber}) => _call(() async {
        await _dio.post('/crm/customers/$contactId/sms', data: {'message': message, if (toNumber != null) 'to_number': toNumber});
      }, 'Could not send SMS');

  Future<void> sendLeadSms(String leadId, {required String message, String? toNumber}) => _call(() async {
        await _dio.post('/crm/leads/$leadId/sms', data: {'message': message, if (toNumber != null) 'to_number': toNumber});
      }, 'Could not send SMS');
}
