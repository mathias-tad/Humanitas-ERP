import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/withholding_cert_models.dart';
import '../repositories/withholding_certs_repository.dart';

final withholdingCertsRepositoryProvider = Provider<WithholdingCertsRepository>(
  (ref) => WithholdingCertsRepository(ref.watch(apiClientProvider)),
);

final withholdingCertPagesProvider = FutureProvider.autoDispose.family<CertPage, ({String? state, String? eimsStatus, String search})>(
  (ref, q) => ref.watch(withholdingCertsRepositoryProvider).list(state: q.state, eimsStatus: q.eimsStatus, search: q.search),
);

final withholdingCertProvider = FutureProvider.autoDispose.family<CertDetail, String>(
  (ref, id) => ref.watch(withholdingCertsRepositoryProvider).get(id),
);

final withholdingCertsForBillProvider = FutureProvider.autoDispose.family<List<CertRow>, String>(
  (ref, billId) => ref.watch(withholdingCertsRepositoryProvider).forBill(billId),
);
