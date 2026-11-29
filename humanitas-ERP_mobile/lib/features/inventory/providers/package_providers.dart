import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';
import '../models/package_models.dart';
import '../repositories/package_repository.dart';

final packageRepositoryProvider = Provider<PackageRepository>((ref) => PackageRepository(ref.watch(apiClientProvider)));

final packageListProvider =
    FutureProvider.autoDispose.family<List<PackageRow>, String>((ref, search) => ref.watch(packageRepositoryProvider).list(search: search));

final packageDetailProvider =
    FutureProvider.autoDispose.family<PackageDetail, String>((ref, id) => ref.watch(packageRepositoryProvider).get(id));

final storageLocationsProvider = FutureProvider.autoDispose<List<StorageLocation>>((ref) => ref.watch(packageRepositoryProvider).storageLocations());
