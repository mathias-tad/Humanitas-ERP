import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';
import 'rental_inspection_screen.dart';
import 'rental_timesheet_screen.dart';

/// Rental bookings list screen.
class RentalBookingsScreen extends ConsumerWidget {
  const RentalBookingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewRentalBookings)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Rental Bookings')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final bookingsAsync = ref.watch(rentalBookingPagesProvider);
    final canCreate = auth.hasPermission(FleetPerm.createRentalBookings);
    final fmt = NumberFormat('#,##0.00');

    return Scaffold(
      appBar: AppBar(title: const Text('Rental Bookings')),
      floatingActionButton: canCreate
          ? FloatingActionButton(
              tooltip: 'New booking',
              onPressed: () {
                ScaffoldMessenger.of(context).showSnackBar(
                  const SnackBar(content: Text('Create booking form coming soon')),
                );
              },
              child: const Icon(Icons.add),
            )
          : null,
      body: bookingsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.read(rentalBookingPagesProvider.notifier).refresh(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (page) {
          if (page.items.isEmpty) {
            return RefreshIndicator(
              onRefresh: () => ref.read(rentalBookingPagesProvider.notifier).refresh(),
              child: ListView(
                children: [
                  SizedBox(height: 120),
                  Center(child: Icon(Icons.car_rental_outlined, size: 64, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  SizedBox(height: 12),
                  Center(child: Text('No rental bookings', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(rentalBookingPagesProvider.notifier).refresh(),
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
                            onPressed: () => ref.read(rentalBookingPagesProvider.notifier).loadMore(),
                            child: const Text('Load more'),
                          ),
                        ],
                      ],
                    ),
                  );
                }
                final booking = page.items[i];
                return _BookingCard(booking: booking, fmt: fmt);
              },
            ),
          );
        },
      ),
    );
  }
}

Color _statusColor(BuildContext context, String status) {
  return switch (status) {
    'draft' => Theme.of(context).colorScheme.onSurfaceVariant,
    'confirmed' => Colors.blue,
    'checked_out' => AppColors.warning,
    'checked_in' => Theme.of(context).colorScheme.secondary,
    'completed' => AppColors.success,
    'cancelled' => Theme.of(context).colorScheme.error,
    _ => Theme.of(context).colorScheme.onSurfaceVariant,
  };
}

class _BookingCard extends StatelessWidget {
  final RentalBooking booking;
  final NumberFormat fmt;
  const _BookingCard({required this.booking, required this.fmt});

  @override
  Widget build(BuildContext context) {
    final dateFormat = DateFormat('dd MMM yyyy');
    final startStr = booking.startDate != null ? dateFormat.format(booking.startDate!) : '-';
    final endStr = booking.endDate != null ? dateFormat.format(booking.endDate!) : '-';
    final color = _statusColor(context, booking.status);

    return Card(
      margin: const EdgeInsets.only(bottom: 8),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: () => _showDetails(context),
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(Icons.car_rental, color: Theme.of(context).colorScheme.primary, size: 20),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      booking.vehiclePlate ?? 'Vehicle',
                      style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 15),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(
                      color: color.withValues(alpha: 0.15),
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      booking.statusLabel,
                      style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: color),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (booking.customerName != null)
                Text(
                  booking.customerName!,
                  style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w500),
                ),
              SizedBox(height: 4),
              Row(
                children: [
                  Icon(Icons.date_range, size: 14, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  SizedBox(width: 4),
                  Text(
                    '$startStr - $endStr',
                    style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                  ),
                ],
              ),
              if (booking.depositAmount > 0) ...[
                SizedBox(height: 4),
                Text(
                  'Deposit: ETB ${fmt.format(booking.depositAmount)}',
                  style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500, color: Theme.of(context).colorScheme.primary),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }

  void _showDetails(BuildContext context) {
    showModalBottomSheet(
      context: context,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Booking: ${booking.vehiclePlate ?? booking.id}',
              style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 12),
            if (booking.customerName != null) Text('Customer: ${booking.customerName}'),
            Text('Status: ${booking.statusLabel}'),
            if (booking.depositAmount > 0) Text('Deposit: ETB ${fmt.format(booking.depositAmount)}'),
            const SizedBox(height: 16),
            Row(
              children: [
                Expanded(
                  child: ElevatedButton.icon(
                    icon: const Icon(Icons.checklist),
                    label: Text('Inspect'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Theme.of(context).colorScheme.primary,
                      foregroundColor: Colors.white,
                    ),
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      Navigator.of(context).push(
                        MaterialPageRoute(
                          builder: (_) => RentalInspectionScreen(bookingId: booking.id),
                        ),
                      );
                    },
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    icon: const Icon(Icons.schedule),
                    label: const Text('Timesheet'),
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      Navigator.of(context).push(
                        MaterialPageRoute(builder: (_) => const RentalTimesheetScreen()),
                      );
                    },
                  ),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
