import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:intl/intl.dart';

import '../../../core/constants/app_colors.dart';
import '../../../core/providers/auth_provider.dart';
import '../../products/widgets/barcode_capture_screen.dart';
import '../models/fleet_models.dart';
import '../providers/fleet_providers.dart';
import '../widgets/add_gps_device_dialog.dart';
import 'fleet_dashboard_screen.dart';

/// GPS device management with tabs: Unclaimed, Pending, Authorized, Unbound.
class GpsDevicesScreen extends ConsumerWidget {
  const GpsDevicesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('fleet') || !auth.hasPermission(FleetPerm.viewGpsDevices)) {
      return Scaffold(
        appBar: AppBar(title: const Text('GPS Devices')),
        body: const Center(child: Text('Access denied')),
      );
    }

    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('GPS Devices'),
          bottom: const TabBar(
            isScrollable: true,
            tabs: [
              Tab(text: 'Unclaimed'),
              Tab(text: 'Pending'),
              Tab(text: 'Authorized'),
              Tab(text: 'Unbound'),
            ],
          ),
        ),
        body: const TabBarView(
          children: [
            _UnclaimedTab(),
            _ManagedDeviceTab(stage: 'pending'),
            _ManagedDeviceTab(stage: 'authorized'),
            _ManagedDeviceTab(stage: 'unbound'),
          ],
        ),
      ),
    );
  }
}

// ── Unclaimed devices tab (plain array from /fleet/devices/unclaimed) ───────

class _UnclaimedTab extends ConsumerWidget {
  const _UnclaimedTab();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final canCreate = auth.hasPermission(FleetPerm.createGpsDevices);
    final devicesAsync = ref.watch(unclaimedDevicesProvider);

    return devicesAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline, size: 48, color: AppColors.error),
              const SizedBox(height: 12),
              Text(e.toString(), textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.invalidate(unclaimedDevicesProvider),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      ),
      data: (devices) {
        return RefreshIndicator(
          onRefresh: () async => ref.invalidate(unclaimedDevicesProvider),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              _InfoCard(count: devices.length, status: 'unclaimed'),
              const SizedBox(height: 12),
              if (canCreate)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: ElevatedButton.icon(
                    onPressed: () => _showClaimDialog(context, ref),
                    icon: const Icon(Icons.add_link, size: 18),
                    label: const Text('Claim device by IMEI'),
                    style: ElevatedButton.styleFrom(
                      backgroundColor: Theme.of(context).colorScheme.primary,
                      foregroundColor: Colors.white,
                    ),
                  ),
                ),
              if (canCreate)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: OutlinedButton.icon(
                    onPressed: () => showDialog<void>(
                      context: context,
                      builder: (_) => AddGpsDeviceDialog(
                        canAuthorize: auth.hasPermission(FleetPerm.authorizeGpsDevices),
                      ),
                    ),
                    icon: const Icon(Icons.add, size: 18),
                    label: const Text('Add device by hand'),
                  ),
                ),
              if (devices.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 48),
                  child: Center(
                    child: Column(
                      children: [
                        Icon(Icons.gps_off_outlined, size: 56, color: AppColors.textSecondaryLight),
                        SizedBox(height: 12),
                        Text('No unclaimed devices'),
                      ],
                    ),
                  ),
                ),
              for (final device in devices)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _UnclaimedDeviceCard(device: device),
                ),
            ],
          ),
        );
      },
    );
  }

  void _showClaimDialog(BuildContext context, WidgetRef ref) {
    showDialog<void>(
      context: context,
      builder: (dialogContext) => _ClaimDialog(ref: ref),
    );
  }
}

class _UnclaimedDeviceCard extends StatelessWidget {
  final UnclaimedDevice device;
  const _UnclaimedDeviceCard({required this.device});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: device.online ? AppColors.success : Colors.grey,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    device.imeiMasked,
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 16,
              runSpacing: 4,
              children: [
                if (device.protocol != null)
                  _detail(context, 'Protocol', device.protocol!),
                _detail(context, 'Messages', '${device.messages}'),
              ],
            ),
            if (device.lastSeen != null) ...[
              const SizedBox(height: 4),
              Text(
                'Last seen: ${DateFormat.yMMMd().add_Hm().format(device.lastSeen!)}',
                style: GoogleFonts.inter(
                  fontSize: 11,
                  color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _detail(BuildContext context, String label, String value) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          '$label: ',
          style: GoogleFonts.inter(
            fontSize: 11,
            color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
          ),
        ),
        Text(
          value,
          style: GoogleFonts.inter(
            fontSize: 11,
            fontWeight: FontWeight.w500,
            color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
          ),
        ),
      ],
    );
  }
}

// ── Managed devices tab (paged from /fleet/devices?stage=...) ───────────────

class _ManagedDeviceTab extends ConsumerWidget {
  final String stage;

  const _ManagedDeviceTab({required this.stage});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final canEdit = auth.hasPermission(FleetPerm.editGpsDevices) || auth.hasPermission(FleetPerm.authorizeGpsDevices);
    final devicesAsync = ref.watch(gpsDevicesProvider(stage));

    return devicesAsync.when(
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.error_outline, size: 48, color: AppColors.error),
              const SizedBox(height: 12),
              Text(e.toString(), textAlign: TextAlign.center),
              const SizedBox(height: 12),
              ElevatedButton(
                onPressed: () => ref.invalidate(gpsDevicesProvider(stage)),
                child: const Text('Retry'),
              ),
            ],
          ),
        ),
      ),
      data: (page) {
        final devices = page.items;

        return RefreshIndicator(
          onRefresh: () async => ref.invalidate(gpsDevicesProvider(stage)),
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              _InfoCard(count: devices.length, status: stage),
              const SizedBox(height: 12),
              if (devices.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: 48),
                  child: Center(
                    child: Column(
                      children: [
                        Icon(Icons.gps_off_outlined, size: 56, color: AppColors.textSecondaryLight),
                        SizedBox(height: 12),
                        Text('No devices in this category'),
                      ],
                    ),
                  ),
                ),
              for (final device in devices)
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: _DeviceCard(
                    device: device,
                    stage: stage,
                    canEdit: canEdit,
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}

// ── Claim dialog ────────────────────────────────────────────────────────────

class _ClaimDialog extends StatefulWidget {
  final WidgetRef ref;

  const _ClaimDialog({required this.ref});

  @override
  State<_ClaimDialog> createState() => _ClaimDialogState();
}

class _ClaimDialogState extends State<_ClaimDialog> {
  final _controller = TextEditingController();
  String? _error;
  bool _loading = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _scanImei() async {
    final result = await Navigator.of(context).push<String>(
      MaterialPageRoute(builder: (_) => const BarcodeCaptureScreen(title: 'Scan IMEI')),
    );
    if (result == null || !mounted) return;
    final scanned = result.trim();
    final extracted = scanned.startsWith('PHONE-') ? scanned : extractImei(scanned);
    if (extracted != null) {
      _controller.text = extracted;
      setState(() => _error = null);
    } else {
      _controller.text = result;
      setState(() => _error = 'Could not extract a valid 15-digit IMEI from scan');
    }
  }

  Future<void> _claim() async {
    final raw = _controller.text.trim();

    if (raw.isEmpty) {
      setState(() => _error = 'Enter a 15-digit IMEI or PHONE-{userId}');
      return;
    }

    // Accept PHONE-... device ids or a valid IMEI
    final imei = extractImei(raw) ?? raw;
    if (!isValidDeviceId(imei)) {
      setState(() => _error = 'Enter a valid 15-digit IMEI or PHONE-{userId}');
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });

    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);

    try {
      await widget.ref.read(fleetRepositoryProvider).claimDevice(imei);
      widget.ref.invalidate(unclaimedDevicesProvider);
      widget.ref.invalidate(gpsDevicesProvider('pending'));
      navigator.pop();
      messenger.showSnackBar(
        const SnackBar(content: Text('Device claimed successfully'), backgroundColor: AppColors.success),
      );
    } catch (e) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = e.toString();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Claim GPS Device'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _controller,
                  decoration: InputDecoration(
                    labelText: 'IMEI or PHONE-{userId}',
                    errorText: _error,
                    border: const OutlineInputBorder(),
                  ),
                  keyboardType: TextInputType.text,
                ),
              ),
              const SizedBox(width: 8),
              IconButton(
                tooltip: 'Scan IMEI',
                onPressed: _loading ? null : _scanImei,
                icon: const Icon(Icons.qr_code_scanner),
              ),
            ],
          ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _loading ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: _loading ? null : _claim,
          child: _loading
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Claim'),
        ),
      ],
    );
  }
}

// ── Info card ────────────────────────────────────────────────────────────────

class _InfoCard extends StatelessWidget {
  final int count;
  final String status;
  const _InfoCard({required this.count, required this.status});

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final statusLabels = {
      'unclaimed': 'Unclaimed devices',
      'pending': 'Pending authorization',
      'authorized': 'Authorized devices',
      'unbound': 'Authorized, not bound to a vehicle',
    };

    return Card(
      color: Theme.of(context).colorScheme.primary.withValues(alpha: 0.08),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Row(
          children: [
            Icon(Icons.router_outlined, color: Theme.of(context).colorScheme.primary, size: 28),
            const SizedBox(width: 12),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '$count ${statusLabels[status] ?? status}',
                  style: GoogleFonts.inter(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
                  ),
                ),
                Text(
                  'GPS tracking devices',
                  style: GoogleFonts.inter(
                    fontSize: 12,
                    color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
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

// ── Device card (managed) ───────────────────────────────────────────────────

class _DeviceCard extends ConsumerWidget {
  final GpsDevice device;
  final String stage;
  final bool canEdit;
  const _DeviceCard({required this.device, required this.stage, required this.canEdit});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 10,
                  height: 10,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: device.online ? AppColors.success : Colors.grey,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    device.imei ?? 'Unknown IMEI',
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      fontWeight: FontWeight.w600,
                      color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(
                    color: _statusColor(device.status).withValues(alpha: 0.1),
                    borderRadius: BorderRadius.circular(4),
                  ),
                  child: Text(
                    device.statusLabel,
                    style: GoogleFonts.inter(
                      fontSize: 10,
                      fontWeight: FontWeight.w700,
                      color: _statusColor(device.status),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Wrap(
              spacing: 16,
              runSpacing: 4,
              children: [
                if (device.serial != null)
                  _detail(context, 'Serial', device.serial!),
                if (device.model != null)
                  _detail(context, 'Model', device.model!),
                if (device.protocol != null)
                  _detail(context, 'Protocol', device.protocol!),
              ],
            ),
            if (device.vehiclePlate != null) ...[
              const SizedBox(height: 6),
              Row(
                children: [
                  Icon(Icons.local_shipping, size: 14, color: Theme.of(context).colorScheme.primary),
                  const SizedBox(width: 6),
                  Text(
                    device.vehiclePlate!,
                    style: GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w500, color: Theme.of(context).colorScheme.primary),
                  ),
                ],
              ),
            ],
            if (device.lastMessageAt != null) ...[
              const SizedBox(height: 4),
              Text(
                'Last seen: ${DateFormat.yMMMd().add_Hm().format(device.lastMessageAt!)}',
                style: GoogleFonts.inter(
                  fontSize: 11,
                  color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
                ),
              ),
            ],
            if (canEdit) ...[
              const SizedBox(height: 10),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  if (stage == 'pending') ...[
                    TextButton(
                      onPressed: () => _authorize(context, ref),
                      child: const Text('Authorize'),
                    ),
                    const SizedBox(width: 8),
                    TextButton(
                      onPressed: () => _revoke(context, ref),
                      style: TextButton.styleFrom(foregroundColor: AppColors.error),
                      child: const Text('Revoke'),
                    ),
                  ],
                  if ((stage == 'authorized' || stage == 'unbound') && device.vehicleId == null)
                    TextButton(
                      onPressed: () => _showBindDialog(context, ref),
                      child: const Text('Bind to vehicle'),
                    ),
                  if ((stage == 'authorized') && device.vehicleId != null)
                    TextButton(
                      onPressed: () => _unbind(context, ref),
                      style: TextButton.styleFrom(foregroundColor: AppColors.warning),
                      child: const Text('Unbind'),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _detail(BuildContext context, String label, String value) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          '$label: ',
          style: GoogleFonts.inter(
            fontSize: 11,
            color: isDark ? AppColors.textSecondaryDark : AppColors.textSecondaryLight,
          ),
        ),
        Text(
          value,
          style: GoogleFonts.inter(
            fontSize: 11,
            fontWeight: FontWeight.w500,
            color: isDark ? AppColors.textPrimaryDark : AppColors.textPrimaryLight,
          ),
        ),
      ],
    );
  }

  void _authorize(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(fleetRepositoryProvider).authorizeDevice(device.id);
      ref.invalidate(gpsDevicesProvider(stage));
      messenger.showSnackBar(
        const SnackBar(content: Text('Device authorized'), backgroundColor: AppColors.success),
      );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
      );
    }
  }

  void _revoke(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(fleetRepositoryProvider).revokeDevice(device.id);
      ref.invalidate(gpsDevicesProvider(stage));
      messenger.showSnackBar(
        const SnackBar(content: Text('Device revoked'), backgroundColor: AppColors.warning),
      );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
      );
    }
  }

  void _unbind(BuildContext context, WidgetRef ref) async {
    final messenger = ScaffoldMessenger.of(context);
    try {
      await ref.read(fleetRepositoryProvider).unbindDevice(device.id);
      ref.invalidate(gpsDevicesProvider(stage));
      messenger.showSnackBar(
        const SnackBar(content: Text('Device unbound'), backgroundColor: AppColors.success),
      );
    } catch (e) {
      messenger.showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
      );
    }
  }

  void _showBindDialog(BuildContext context, WidgetRef ref) {
    showDialog<void>(
      context: context,
      builder: (_) => _BindDialog(deviceId: device.id, ref: ref, stage: stage),
    );
  }

  Color _statusColor(String s) => switch (s) {
        'pending' => AppColors.warning,
        'authorized' => AppColors.success,
        'revoked' => AppColors.error,
        _ => Colors.grey,
      };
}

class _BindDialog extends StatefulWidget {
  final String deviceId;
  final WidgetRef ref;
  final String stage;
  const _BindDialog({required this.deviceId, required this.ref, required this.stage});

  @override
  State<_BindDialog> createState() => _BindDialogState();
}

class _BindDialogState extends State<_BindDialog> {
  final _controller = TextEditingController();
  bool _loading = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  Future<void> _bind() async {
    final vehicleId = _controller.text.trim();
    if (vehicleId.isEmpty) return;

    setState(() => _loading = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);

    try {
      await widget.ref.read(fleetRepositoryProvider).bindDevice(widget.deviceId, vehicleId);
      widget.ref.invalidate(gpsDevicesProvider(widget.stage));
      navigator.pop();
      messenger.showSnackBar(
        const SnackBar(content: Text('Device bound to vehicle'), backgroundColor: AppColors.success),
      );
    } catch (e) {
      if (mounted) setState(() => _loading = false);
      messenger.showSnackBar(
        SnackBar(content: Text(e.toString()), backgroundColor: AppColors.error),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('Bind to Vehicle'),
      content: TextField(
        controller: _controller,
        decoration: const InputDecoration(
          labelText: 'Vehicle ID',
          border: OutlineInputBorder(),
        ),
      ),
      actions: [
        TextButton(
          onPressed: _loading ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        ElevatedButton(
          onPressed: _loading ? null : _bind,
          child: _loading
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : const Text('Bind'),
        ),
      ],
    );
  }
}
