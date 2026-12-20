import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/vendor_bill_models.dart';
import '../repositories/vendor_bills_repository.dart';

final vendorBillsRepositoryProvider = Provider<VendorBillsRepository>((ref) => VendorBillsRepository(ref.watch(apiClientProvider)));

final vendorBillPagesProvider = FutureProvider.autoDispose.family<BillPage, ({String tab, String search})>(
  (ref, q) => ref.watch(vendorBillsRepositoryProvider).list(tab: q.tab, search: q.search),
);

final vendorBillProvider = FutureProvider.autoDispose.family<BillDetail, String>(
  (ref, id) => ref.watch(vendorBillsRepositoryProvider).get(id),
);

final withholdingRatesProvider = FutureProvider.autoDispose<List<WithholdingRate>>(
  (ref) => ref.watch(vendorBillsRepositoryProvider).fetchWithholdingRates(),
);

final orderBillsProvider = FutureProvider.autoDispose.family<OrderBills, String>(
  (ref, orderId) => ref.watch(vendorBillsRepositoryProvider).orderBills(orderId),
);
