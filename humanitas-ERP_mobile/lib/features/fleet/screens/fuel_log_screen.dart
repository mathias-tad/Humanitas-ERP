import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../providers/fleet_providers.dart';
import 'fleet_dashboard_screen.dart';

/// Fuel log list screen for a specific vehicle.
class FuelLogScreen extends ConsumerWidget {
  final String vehicleId;
  const FuelLogScreen({super.key, required this.vehicleId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewFuelLogs)) {
      return Scaffold(
        appBar: AppBar(title: const Text('Fuel Logs')),
        body: const Center(child: Text('Access denied')),
      );
    }
    final logsAsync = ref.watch(fuelLogPagesProvider(vehicleId));
    final canCreate = auth.hasPermission(FleetPerm.createFuelLogs);
    final fmt = NumberFormat('#,##0.00');

    return Scaffold(
      appBar: AppBar(title: const Text('Fuel Logs')),
      floatingActionButton: canCreate
          ? FloatingActionButton(
              tooltip: 'Add fuel log',
              onPressed: () => _showAddForm(context, ref),
              child: const Icon(Icons.add),
            )
          : null,
      body: logsAsync.when(
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text('Error: $e', textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.read(fuelLogPagesProvider(vehicleId).notifier).refresh(),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
        data: (page) {
          if (page.items.isEmpty) {
            return RefreshIndicator(
              onRefresh: () => ref.read(fuelLogPagesProvider(vehicleId).notifier).refresh(),
              child: ListView(
                children: [
                  SizedBox(height: 120),
                  Center(child: Icon(Icons.local_gas_station_outlined, size: 64, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                  SizedBox(height: 12),
                  Center(child: Text('No fuel logs', style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant))),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.read(fuelLogPagesProvider(vehicleId).notifier).refresh(),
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
                            onPressed: () => ref.read(fuelLogPagesProvider(vehicleId).notifier).loadMore(),
                            child: const Text('Load more'),
                          ),
                        ],
                      ],
                    ),
                  );
                }
                final log = page.items[i];
                final dateStr = log.loggedAt != null
                    ? DateFormat('dd MMM yyyy').format(log.loggedAt!)
                    : '';
                return Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const Icon(Icons.local_gas_station, color: AppColors.warning, size: 20),
                            const SizedBox(width: 8),
                            Text(
                              '${fmt.format(log.litres)} L',
                              style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 16),
                            ),
                            const Spacer(),
                            Text(
                              'ETB ${fmt.format(log.totalCost)}',
                              style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 14, color: Theme.of(context).colorScheme.primary),
                            ),
                          ],
                        ),
                        const SizedBox(height: 8),
                        Row(
                          children: [
                            _InfoChip(label: '${fmt.format(log.pricePerLitre)} ETB/L'),
                            const SizedBox(width: 8),
                            _InfoChip(label: '${fmt.format(log.odometerKm)} km'),
                          ],
                        ),
                        if (log.station != null) ...[
                          SizedBox(height: 6),
                          Row(
                            children: [
                              Icon(Icons.location_on_outlined, size: 14, color: Theme.of(context).colorScheme.onSurfaceVariant),
                              SizedBox(width: 4),
                              Expanded(
                                child: Text(
                                  log.station!,
                                  style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                                  overflow: TextOverflow.ellipsis,
                                ),
                              ),
                            ],
                          ),
                        ],
                        if (dateStr.isNotEmpty) ...[
                          SizedBox(height: 4),
                          Text(dateStr, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
                        ],
                        if (log.notes != null) ...[
                          SizedBox(height: 4),
                          Text(
                            log.notes!,
                            style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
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

  void _showAddForm(BuildContext context, WidgetRef ref) {
    showModalBottomSheet(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => _AddFuelLogForm(vehicleId: vehicleId, ref: ref),
    );
  }
}

class _InfoChip extends StatelessWidget {
  final String label;
  const _InfoChip({required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surfaceContainerLow,
        borderRadius: BorderRadius.circular(4),
      ),
      child: Text(label, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
    );
  }
}

class _AddFuelLogForm extends StatefulWidget {
  final String vehicleId;
  final WidgetRef ref;
  const _AddFuelLogForm({required this.vehicleId, required this.ref});

  @override
  State<_AddFuelLogForm> createState() => _AddFuelLogFormState();
}

class _AddFuelLogFormState extends State<_AddFuelLogForm> {
  final _litresCtrl = TextEditingController();
  final _priceCtrl = TextEditingController();
  final _stationCtrl = TextEditingController();
  final _odometerCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _litresCtrl.dispose();
    _priceCtrl.dispose();
    _stationCtrl.dispose();
    _odometerCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  double get _totalCost {
    final l = double.tryParse(_litresCtrl.text) ?? 0;
    final p = double.tryParse(_priceCtrl.text) ?? 0;
    return l * p;
  }

  Future<void> _submit() async {
    final litres = double.tryParse(_litresCtrl.text);
    final price = double.tryParse(_priceCtrl.text);
    if (litres == null || litres <= 0 || price == null || price <= 0) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Please enter valid litres and price'), backgroundColor: Theme.of(context).colorScheme.error),
      );
      return;
    }
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final errorColor = Theme.of(context).colorScheme.error;
    final nav = Navigator.of(context);
    try {
      await widget.ref.read(fleetRepositoryProvider).createFuelLog({
        'vehicle_id': widget.vehicleId,
        'litres': litres,
        'price_per_litre': price,
        'total_cost': _totalCost,
        if (_stationCtrl.text.trim().isNotEmpty) 'station': _stationCtrl.text.trim(),
        if (_odometerCtrl.text.trim().isNotEmpty) 'odometer_km': double.tryParse(_odometerCtrl.text),
        if (_notesCtrl.text.trim().isNotEmpty) 'notes': _notesCtrl.text.trim(),
      });
      messenger.showSnackBar(
        const SnackBar(content: Text('Fuel log added'), backgroundColor: AppColors.success),
      );
      widget.ref.invalidate(fuelLogPagesProvider(widget.vehicleId));
      nav.pop();
    } catch (e) {
      messenger.showSnackBar(SnackBar(content: Text('Error: $e'), backgroundColor: errorColor));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(
        left: 16,
        right: 16,
        top: 16,
        bottom: MediaQuery.of(context).viewInsets.bottom + 16,
      ),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('Add Fuel Log', style: GoogleFonts.inter(fontSize: 18, fontWeight: FontWeight.w700)),
            const SizedBox(height: 16),
            TextField(
              controller: _litresCtrl,
              decoration: const InputDecoration(labelText: 'Litres *', border: OutlineInputBorder()),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setState(() {}),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _priceCtrl,
              decoration: const InputDecoration(labelText: 'Price per litre (ETB) *', border: OutlineInputBorder()),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              onChanged: (_) => setState(() {}),
            ),
            SizedBox(height: 8),
            Text(
              'Total: ETB ${NumberFormat('#,##0.00').format(_totalCost)}',
              style: GoogleFonts.inter(fontWeight: FontWeight.w600, color: Theme.of(context).colorScheme.primary),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _stationCtrl,
              decoration: const InputDecoration(labelText: 'Station', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _odometerCtrl,
              decoration: const InputDecoration(labelText: 'Odometer (km)', border: OutlineInputBorder()),
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _notesCtrl,
              decoration: const InputDecoration(labelText: 'Notes', border: OutlineInputBorder()),
              maxLines: 2,
            ),
            SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                onPressed: _saving ? null : _submit,
                style: ElevatedButton.styleFrom(
                  backgroundColor: Theme.of(context).colorScheme.primary,
                  foregroundColor: Colors.white,
                ),
                child: _saving ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Text('Save'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
