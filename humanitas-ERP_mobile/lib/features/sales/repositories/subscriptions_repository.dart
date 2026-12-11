import 'package:dio/dio.dart';

import '../../../core/api/api_client.dart';
import '../models/subscription_models.dart';

class SubscriptionsApiException implements Exception {
  final String message;
  const SubscriptionsApiException(this.message);
  @override
  String toString() => message;
}

class SubscriptionsRepository {
  final ApiClient _apiClient;
  SubscriptionsRepository(this._apiClient);

  Never _fail(DioException e, String fallback) {
    final data = e.response?.data;
    var message = fallback;
    if (data is Map && data['message'] != null) {
      final m = data['message'];
      message = m is List ? m.join('\n') : m.toString();
    } else if (e.type == DioExceptionType.connectionError || e.type == DioExceptionType.connectionTimeout) {
      message = 'No connection to the server. Check your internet and try again.';
    }
    throw SubscriptionsApiException(message);
  }

  Future<SubscriptionPage> list({String? state, String search = '', int page = 1, int limit = 40}) async {
    try {
      final res = await _apiClient.dio.get('/sales/subscriptions', queryParameters: {
        'state': ?state,
        if (search.isNotEmpty) 'search': search,
        'page': page,
        'limit': limit,
      });
      return SubscriptionPage.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load subscriptions');
    }
  }

  Future<SubscriptionDetail> get(String id) async {
    try {
      final res = await _apiClient.dio.get('/sales/subscriptions/$id');
      return SubscriptionDetail.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load the subscription');
    }
  }

  Future<void> activate(String id) async {
    try {
      await _apiClient.dio.post('/sales/subscriptions/$id/activate');
    } on DioException catch (e) {
      _fail(e, 'Could not activate the subscription');
    }
  }

  Future<void> pause(String id) async {
    try {
      await _apiClient.dio.post('/sales/subscriptions/$id/pause');
    } on DioException catch (e) {
      _fail(e, 'Could not pause the subscription');
    }
  }

  Future<void> close(String id, {required String reason, String? note}) async {
    try {
      await _apiClient.dio.post('/sales/subscriptions/$id/close', data: {
        'reason': reason,
        'note': ?note,
      });
    } on DioException catch (e) {
      _fail(e, 'Could not close the subscription');
    }
  }

  Future<void> generateInvoice(String id) async {
    try {
      await _apiClient.dio.post('/sales/subscriptions/$id/invoice');
    } on DioException catch (e) {
      _fail(e, 'Could not generate the invoice');
    }
  }

  Future<void> renew(String id) async {
    try {
      await _apiClient.dio.post('/sales/subscriptions/$id/renew');
    } on DioException catch (e) {
      _fail(e, 'Could not renew the subscription');
    }
  }

  Future<MrrSummary> mrr({int months = 12}) async {
    try {
      final res = await _apiClient.dio.get('/sales/subscriptions/mrr', queryParameters: {'months': months});
      return MrrSummary.fromJson(res.data as Map<String, dynamic>);
    } on DioException catch (e) {
      _fail(e, 'Could not load MRR data');
    }
  }

  Future<List<SubscriptionPlan>> listPlans() async {
    try {
      final res = await _apiClient.dio.get('/sales/subscription-plans');
      return (res.data as List).map((e) => SubscriptionPlan.fromJson(e as Map<String, dynamic>)).toList();
    } on DioException catch (e) {
      _fail(e, 'Could not load subscription plans');
    }
  }
}
