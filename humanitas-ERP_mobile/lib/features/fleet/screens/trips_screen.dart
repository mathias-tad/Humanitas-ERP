import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../providers/fleet_providers.dart';

/// Trip list screen for a specific vehicle.
class TripsScreen extends ConsumerWidget {
  final String vehicleId;
  const TripsScreen({super.key, required this.vehicleId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tripsAsync = ref.watch(tripPagesProvider(vehicleId));
    final fmt = NumberFormat('#,##0.0');

    return Scaffold(
      appBar: AppBar(title: const Text('Trips')),
      body: tripsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.read(tripPagesProvider(vehicleId).notifier).refresh(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (page) {
          if (page.items.isEmpty) {
            return RefreshIndicator(
              onRefresh: () => ref.read(tripPagesProvider(vehicleId).notifier).refresh(),
              child: ListView(
                children: [
                  SizedBox(height: 120),
                  Center(child: Icon(Icons.route_outlined, size: 64, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  SizedBox(height: 12),
                  Center(child: Text('No trips recorded', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(tripPagesProvider(vehicleId).notifier).refresh(),
            child: ListView.builder(
              padding: const EdgeInsets.all(12),
              itemCount: page.items.length + 1,
              itemBuilder: (context, i) {
                if (i == page.items.length) {
                  return Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Column(
                      children: [
                        Text(
                          'Showing ${page.items.length} of ${page.total}',
                          style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                        if (page.hasMore) ...[
                          const SizedBox(height: 8),
                          OutlinedButton(
                            onPressed: () => ref.read(tripPagesProvider(vehicleId).notifier).loadMore(),
                            child: const Text('Load more'),
                          ),
                        ],
                      ],
                    ),
                  );
                }
                final trip = page.items[i];
                final startStr = trip.startTime != null
                    ? DateFormat('dd MMM HH:mm').format(trip.startTime!)
                    : '';
                final endStr = trip.endTime != null
                    ? DateFormat('HH:mm').format(trip.endTime!)
                    : '';

                return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        // Start -> End addresses
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Column(
                              children: [
                                Icon(Icons.trip_origin, size: 16, color: AppColors.success),
                                Container(width: 2, height: 20, color: Theme.of(context).dividerColor),
                                Icon(Icons.location_on, size: 16, color: Theme.of(context).colorScheme.error),
                              ],
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    trip.startAddress ?? 'Start',
                                    style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w500),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                  const SizedBox(height: 14),
                                  Text(
                                    trip.endAddress ?? 'End',
                                    style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w500),
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 10),
                        // Stats row
                        Row(
                          children: [
                            _TripStat(icon: Icons.straighten, label: '${fmt.format(trip.distanceKm)} km'),
                            const SizedBox(width: 16),
                            _TripStat(icon: Icons.timer_outlined, label: trip.durationFormatted),
                            const SizedBox(width: 16),
                            _TripStat(icon: Icons.speed, label: '${fmt.format(trip.avgSpeed)} avg'),
                            const SizedBox(width: 16),
                            _TripStat(icon: Icons.speed, label: '${fmt.format(trip.maxSpeed)} max'),
                          ],
                        ),
                        if (startStr.isNotEmpty) ...[
                          SizedBox(height: 6),
                          Text(
                            '$startStr - $endStr',
                            style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant),
                          ),
                        ],
                      ],
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}

class _TripStat extends StatelessWidget {
  final IconData icon;
  final String label;
  const _TripStat({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 13, color: Theme.of(context).colorScheme.onSurfaceVariant),
        SizedBox(width: 3),
        Text(label, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
      ],
    );
  }
}
