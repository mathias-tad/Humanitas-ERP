import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/cancel_request_models.dart';
import '../models/invoicing_models.dart';
import '../repositories/invoicing_repository.dart';

final invoicingRepositoryProvider = Provider<InvoicingRepository>((ref) => InvoicingRepository(ref.watch(apiClientProvider)));

/// Cancellations at MoR: 'pending' or all (null).
final cancelRequestsProvider = FutureProvider.autoDispose.family<List<CancelRequest>, String?>(
  (ref, state) => ref.watch(invoicingRepositoryProvider).cancelRequests(state: state),
);

/// Invoices load 40 at a time; more load as the list is scrolled (AGENTS.md rule 24 item 21).
class InvoicePager extends StateNotifier<AsyncValue<InvoicePage>> {
  final InvoicingRepository _repo;
  final ({String filter, String state, String search, String paymentState, String documentType}) _query;
  bool _loadingMore = false;

  InvoicePager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.list(filter: _query.filter, state: _query.state, search: _query.search, paymentState: _query.paymentState, documentType: _query.documentType),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.list(
        filter: _query.filter,
        state: _query.state,
        search: _query.search,
        paymentState: _query.paymentState,
        documentType: _query.documentType,
        page: current.page + 1,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // The list keeps what it has; pulling down tries again.
    } finally {
      _loadingMore = false;
    }
  }
}

final invoicePagesProvider = StateNotifierProvider.autoDispose
    .family<InvoicePager, AsyncValue<InvoicePage>, ({String filter, String state, String search, String paymentState, String documentType})>(
        (ref, q) => InvoicePager(ref.watch(invoicingRepositoryProvider), q));

class CreditNotePager extends StateNotifier<AsyncValue<InvoicePage>> {
  final InvoicingRepository _repo;
  final ({String state, String search}) _query;
  bool _loadingMore = false;

  CreditNotePager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(
      () => _repo.list(
        documentType: 'CRE',
        state: _query.state,
        search: _query.search,
      ),
    );
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.list(
        documentType: 'CRE',
        state: _query.state,
        search: _query.search,
        page: current.page + 1,
      );
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
    } finally {
      _loadingMore = false;
    }
  }
}

final creditNotePagesProvider = StateNotifierProvider.autoDispose
    .family<CreditNotePager, AsyncValue<InvoicePage>, ({String state, String search})>(
        (ref, q) => CreditNotePager(ref.watch(invoicingRepositoryProvider), q));

/// Customer payments, 40 at a time.
class CustomerPaymentPager extends StateNotifier<AsyncValue<CustomerPaymentPage>> {
  final InvoicingRepository _repo;
  final ({String tab, String search}) _query;
  bool _loadingMore = false;

  CustomerPaymentPager(this._repo, this._query) : super(const AsyncValue.loading()) {
    refresh();
  }

  Future<void> refresh() async {
    final next = await AsyncValue.guard(() => _repo.listPayments(tab: _query.tab, search: _query.search));
    if (mounted) state = next;
  }

  Future<void> loadMore() async {
    final current = state.asData?.value;
    if (current == null || !current.hasMore || _loadingMore) return;
    _loadingMore = true;
    try {
      final next = await _repo.listPayments(tab: _query.tab, search: _query.search, page: current.page + 1);
      if (mounted) state = AsyncValue.data(current.append(next));
    } catch (_) {
      // The list keeps what it has; pulling down tries again.
    } finally {
      _loadingMore = false;
    }
  }
}

final customerPaymentPagesProvider = StateNotifierProvider.autoDispose
    .family<CustomerPaymentPager, AsyncValue<CustomerPaymentPage>, ({String tab, String search})>(
        (ref, q) => CustomerPaymentPager(ref.watch(invoicingRepositoryProvider), q));

final invoiceDetailProvider =
    FutureProvider.autoDispose.family<InvoiceDetail, String>((ref, id) => ref.watch(invoicingRepositoryProvider).get(id));

final salesOrderInvoicesProvider =
    FutureProvider.autoDispose.family<SalesOrderInvoices, String>((ref, orderId) => ref.watch(invoicingRepositoryProvider).orderInvoices(orderId));
