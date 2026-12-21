import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import '../../attendance/providers/admin_attendance_provider.dart';
import '../models/biometric_enrollment.dart';
import '../../devices/models/terminal_biometrics.dart';
import '../models/user_model.dart';
import '../providers/users_provider.dart';

/// Employee page (opened from Employees): everything about the employee by category, and the
/// Biometric ID with what is registered on the terminals (fingerprint, palm, face, card).
class UserDetailScreen extends ConsumerStatefulWidget {
  final UserModel user;
  const UserDetailScreen({super.key, required this.user});

  @override
  ConsumerState<UserDetailScreen> createState() => _UserDetailScreenState();
}

class _UserDetailScreenState extends ConsumerState<UserDetailScreen> with SingleTickerProviderStateMixin {
  late TabController _tabCtrl;

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 4, vsync: this);
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.user;
    final initials = user.displayName.trim().split(' ').take(2)
        .map((w) => w.isNotEmpty ? w[0].toUpperCase() : '').join();
    final detail = ref.watch(employeeDetailProvider(user.id)).valueOrNull;
    final biometricId = detail?['biometric_pin']?.toString() ?? user.biometricPin;

    return Scaffold(
      backgroundColor: Theme.of(context).colorScheme.surface,
      appBar: AppBar(
        backgroundColor: Theme.of(context).colorScheme.surfaceContainer,
        title: Text(user.displayName, style: GoogleFonts.inter(fontWeight: FontWeight.w600)),
        bottom: TabBar(
          controller: _tabCtrl,
          isScrollable: true,
          labelStyle: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 13),
          tabs: const [
            Tab(text: 'Work'),
            Tab(text: 'Personal'),
            Tab(text: 'Biometrics'),
            Tab(text: 'Attendance'),
          ],
        ),
      ),
      body: Column(
        children: [
          // ── Profile header ─────────────────────────────────────────
          Container(
            color: Theme.of(context).colorScheme.surfaceContainer,
            padding: EdgeInsets.fromLTRB(20, 16, 20, 16),
            child: Row(children: [
              CircleAvatar(
                radius: 30,
                backgroundColor: Theme.of(context).colorScheme.primary.withValues(alpha: 0.15),
                child: Text(initials, style: GoogleFonts.inter(fontWeight: FontWeight.bold, color: Theme.of(context).colorScheme.primary, fontSize: 18)),
              ),
              SizedBox(width: 14),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(user.displayName, style: GoogleFonts.inter(fontWeight: FontWeight.w700, fontSize: 16,
                    color: Theme.of(context).colorScheme.onSurface)),
                if ((user.position ?? '').isNotEmpty)
                  Text(user.position!, style: GoogleFonts.inter(fontSize: 13,
                      color: Theme.of(context).colorScheme.onSurfaceVariant)),
                if (biometricId != null && biometricId.isNotEmpty)
                  Text('Biometric ID $biometricId', style: GoogleFonts.inter(fontSize: 12,
                      color: Theme.of(context).colorScheme.onSurfaceVariant)),
              ])),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: (user.isActive ? AppColors.success : Theme.of(context).colorScheme.error).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Text(user.isActive ? 'Active' : 'Inactive',
                    style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700,
                        color: user.isActive ? AppColors.success : Theme.of(context).colorScheme.error)),
              ),
            ]),
          ),

          // ── Tabs ───────────────────────────────────────────────────
          Expanded(
            child: TabBarView(
              controller: _tabCtrl,
              children: [
                _WorkTab(user: user),
                _PersonalTab(userId: user.id),
                _BiometricsTab(userId: user.id, fallbackPin: user.biometricPin),
                _AttendanceTab(userId: user.id),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ── Shared rows ───────────────────────────────────────────────────────────

class _InfoRow {
  final IconData icon;
  final String label;
  final String value;
  const _InfoRow({required this.icon, required this.label, required this.value});
}

String _text(Object? v) {
  final s = v?.toString().trim() ?? '';
  return s.isEmpty ? '—' : s;
}

String _words(Object? v) {
  final s = v?.toString().trim() ?? '';
  if (s.isEmpty) return '—';
  return s.replaceAll('_', ' ').split(' ').map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1)}').join(' ');
}

String _date(Object? v) {
  final s = v?.toString() ?? '';
  if (s.isEmpty) return '—';
  final dt = DateTime.tryParse(s);
  if (dt == null) return s;
  const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${dt.day} ${m[dt.month - 1]} ${dt.year}';
}

class _Rows extends StatelessWidget {
  final List<_InfoRow> rows;
  final String? heading;
  const _Rows({required this.rows, this.heading});

  @override
  Widget build(BuildContext context) {
    return Card(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (heading != null)
            Padding(
              padding: EdgeInsets.fromLTRB(16, 10, 16, 2),
              child: Text(heading!, style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700,
                  color: Theme.of(context).colorScheme.onSurfaceVariant)),
            ),
          for (var i = 0; i < rows.length; i++) ...[
            if (i > 0) Divider(height: 1, indent: 16, endIndent: 16),
            ListTile(
              leading: Icon(rows[i].icon, color: Theme.of(context).colorScheme.primary, size: 20),
              title: Text(rows[i].label, style: GoogleFonts.inter(fontSize: 12,
                  color: Theme.of(context).colorScheme.onSurfaceVariant)),
              subtitle: Text(rows[i].value, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w500,
                  color: Theme.of(context).colorScheme.onSurface)),
              dense: true,
            ),
          ],
        ]),
      ),
    );
  }
}

// ── Work tab ───────────────────────────────────────────────────────────────

class _WorkTab extends ConsumerWidget {
  final UserModel user;
  const _WorkTab({required this.user});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    // Full record when the signed-in user may see it (view_users); the list fields otherwise.
    final d = ref.watch(employeeDetailProvider(user.id)).valueOrNull ?? const <String, dynamic>{};
    final address = [d['address'], d['city'], d['state'], d['country'], d['postal_code']]
        .where((v) => v != null && v.toString().trim().isNotEmpty)
        .join(', ');
    return ListView(padding: const EdgeInsets.all(16), children: [
      _Rows(heading: 'Work information', rows: [
        _InfoRow(icon: Icons.work_outline_rounded, label: 'Position', value: _text(d['position'] ?? user.position)),
        _InfoRow(icon: Icons.corporate_fare_rounded, label: 'Department', value: _text(d['department'] ?? user.department)),
        _InfoRow(icon: Icons.shield_outlined, label: 'Role', value: _text(d['role_name'] ?? user.role)),
        _InfoRow(icon: Icons.badge_outlined, label: 'Employment type', value: _words(d['employment_type'])),
        _InfoRow(icon: Icons.calendar_today_rounded, label: 'Hire date', value: _date(d['hire_date'] ?? user.hireDate)),
        _InfoRow(icon: Icons.pin_outlined, label: 'Biometric ID', value: _text(d['biometric_pin'] ?? user.biometricPin)),
      ]),
      const SizedBox(height: 12),
      _Rows(heading: 'Contact', rows: [
        _InfoRow(icon: Icons.email_outlined, label: 'Email', value: _text(d['email'] ?? user.email)),
        _InfoRow(icon: Icons.phone_outlined, label: 'Phone', value: _text(d['phone'] ?? user.phone)),
        _InfoRow(icon: Icons.home_outlined, label: 'Address', value: address.isEmpty ? '—' : address),
      ]),
    ]);
  }
}

// ── Personal tab ───────────────────────────────────────────────────────────

class _PersonalTab extends ConsumerWidget {
  final String userId;
  const _PersonalTab({required this.userId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return ref.watch(employeeDetailProvider(userId)).when(
      loading: () => Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Padding(
        padding: const EdgeInsets.all(24),
        child: Text('Personal details need access to employee records.', textAlign: TextAlign.center,
            style: GoogleFonts.inter(color: Theme.of(context).colorScheme.onSurfaceVariant)),
      )),
      data: (d) => ListView(padding: const EdgeInsets.all(16), children: [
        _Rows(heading: 'Personal information', rows: [
          _InfoRow(icon: Icons.cake_outlined, label: 'Date of birth', value: _date(d['birth_date'])),
          _InfoRow(icon: Icons.person_outline, label: 'Gender', value: _words(d['gender'])),
          _InfoRow(icon: Icons.favorite_border, label: 'Marital status', value: _words(d['marital_status'])),
          _InfoRow(icon: Icons.flag_outlined, label: 'Nationality', value: _text(d['nationality'])),
          _InfoRow(icon: Icons.credit_card_outlined, label: 'National ID', value: _text(d['national_id'])),
        ]),
        const SizedBox(height: 12),
        _Rows(heading: 'Emergency contact', rows: [
          _InfoRow(icon: Icons.contact_emergency_outlined, label: 'Name', value: _text(d['emergency_contact_name'])),
          _InfoRow(icon: Icons.phone_outlined, label: 'Phone', value: _text(d['emergency_contact_phone'])),
          _InfoRow(icon: Icons.people_outline, label: 'Relationship', value: _words(d['emergency_contact_relationship'])),
        ]),
      ]),
    );
  }
}

// ── Biometrics tab ─────────────────────────────────────────────────────────

const _methodIcons = <String, IconData>{
  'fingerprint': Icons.fingerprint_rounded,
  'palm': Icons.back_hand_outlined,
  'face': Icons.face_rounded,
  'card': Icons.credit_card_rounded,
};

class _BiometricsTab extends ConsumerWidget {
  final String userId;
  final String? fallbackPin;

  const _BiometricsTab({required this.userId, required this.fallbackPin});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final asyncStatus = ref.watch(biometricStatusProvider(userId));

    return asyncStatus.when(
      loading: () => Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
        Icon(Icons.fingerprint, size: 56, color: Theme.of(context).colorScheme.onSurfaceVariant),
        SizedBox(height: 12),
        Text('Could not load biometric status', style: GoogleFonts.inter(color: Theme.of(context).colorScheme.onSurfaceVariant)),
        SizedBox(height: 8),
        Text(e.toString().replaceAll('Exception: ', ''), textAlign: TextAlign.center,
            style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
        const SizedBox(height: 16),
        ElevatedButton.icon(icon: const Icon(Icons.refresh), label: const Text('Retry'),
            onPressed: () => ref.invalidate(biometricStatusProvider(userId))),
      ])),
      data: (status) {
        final methods = enrollmentMethods(status);
        final pin = status['biometricPin']?.toString() ?? fallbackPin;
        final devices = status['deviceRegistrations'];
        final deviceList = devices is List
            ? devices.map((d) => Map<String, dynamic>.from(d as Map)).toList()
            : <Map<String, dynamic>>[];

        return ListView(
          padding: EdgeInsets.all(16),
          children: [
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              child: ListTile(
                leading: Icon(Icons.pin_outlined, color: Theme.of(context).colorScheme.primary),
                title: Text('Biometric ID', style: GoogleFonts.inter(fontSize: 12,
                    color: Theme.of(context).colorScheme.onSurfaceVariant)),
                subtitle: Text(_text(pin), style: GoogleFonts.inter(fontSize: 20, fontWeight: FontWeight.w700,
                    color: Theme.of(context).colorScheme.onSurface)),
              ),
            ),
            SizedBox(height: 16),
            Text('Registered on the terminals', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700,
                color: Theme.of(context).colorScheme.onSurfaceVariant)),
            const SizedBox(height: 10),
            Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
              child: Column(children: [
                for (var i = 0; i < methods.length; i++) ...[
                  if (i > 0) const Divider(height: 1, indent: 16, endIndent: 16),
                  _BiometricRow(method: methods[i]),
                ],
              ]),
            ),
            SizedBox(height: 20),
            Text('Terminals', style: GoogleFonts.inter(fontSize: 13, fontWeight: FontWeight.w700,
                color: Theme.of(context).colorScheme.onSurfaceVariant)),
            SizedBox(height: 10),
            if (deviceList.isEmpty)
              Text('Not on any terminal yet. Sync Users on Devices, or the first punch on an authorized terminal links the employee.',
                  style: GoogleFonts.inter(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant))
            else
              ...deviceList.map((d) => Card(
                margin: EdgeInsets.only(bottom: 8),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                child: ListTile(
                  leading: Icon(Icons.devices_rounded, color: Theme.of(context).colorScheme.primary),
                  title: Text(d['device_name']?.toString() ?? 'Terminal',
                      style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
                  subtitle: Text(
                      [
                        'SN ${_text(d['serial_number'])} · ID ${_text(d['enrollment_number'] ?? d['device_user_id'])}',
                        if (d['takes'] is List)
                          'Takes ${bioKindsLabel((d['takes'] as List).map((e) => e.toString()).toList())!.toLowerCase()}',
                        if (terminalTemplatesLine(d['templates']) != null) terminalTemplatesLine(d['templates'])!,
                      ].join('\n'),
                      style: GoogleFonts.inter(fontSize: 12)),
                  trailing: Text(_words(d['sync_status']), style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600)),
                ),
              )),
          ],
        );
      },
    );
  }
}

class _BiometricRow extends StatelessWidget {
  final EnrollmentMethod method;

  const _BiometricRow({required this.method});

  @override
  Widget build(BuildContext context) {
    final enrolled = method.enrolled;
    return ListTile(
      leading: Icon(_methodIcons[method.key] ?? Icons.fingerprint_rounded, color: enrolled ? AppColors.success : Theme.of(context).colorScheme.onSurfaceVariant, size: 22),
      title: Text(method.label, style: GoogleFonts.inter(fontSize: 14, fontWeight: FontWeight.w500)),
      subtitle: Text(method.detail, style: GoogleFonts.inter(fontSize: 12)),
      trailing: Container(
        padding: EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: (enrolled ? AppColors.success : Theme.of(context).colorScheme.onSurfaceVariant).withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Text(enrolled ? 'Registered' : 'Not registered',
            style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w700,
                color: enrolled ? AppColors.success : Theme.of(context).colorScheme.onSurfaceVariant)),
      ),
      dense: true,
    );
  }
}

// ── Attendance tab ─────────────────────────────────────────────────────────

class _AttendanceTab extends ConsumerWidget {
  final String userId;

  const _AttendanceTab({required this.userId});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = DateTime.now();
    final key = (month: now.month, year: now.year);
    final asyncRecords = ref.watch(allRecordsProvider(key));

    return asyncRecords.when(
      loading: () => Center(child: CircularProgressIndicator()),
      error: (e, _) => Center(child: Text('Could not load attendance',
          style: GoogleFonts.inter(color: Theme.of(context).colorScheme.onSurfaceVariant))),
      data: (all) {
        final records = all.where((r) => r.userId == userId).toList();
        if (records.isEmpty) {
          return Center(child: Text('No records this month',
              style: GoogleFonts.inter(fontSize: 15, color: Theme.of(context).colorScheme.onSurfaceVariant)));
        }
        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: records.length,
          separatorBuilder: (_, _) => const SizedBox(height: 8),
          itemBuilder: (ctx, i) {
            final r = records[i];
            final statusColor = _statusColor(context, r.status);
            return Card(
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
              child: ListTile(
                leading: CircleAvatar(radius: 18,
                    backgroundColor: statusColor.withValues(alpha: 0.12),
                    child: Icon(Icons.event_available_rounded, color: statusColor, size: 18)),
                title: Text(_formatDate(r.date), style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 13)),
                subtitle: Text(
                  '${_fmt(r.clockInTime)} → ${_fmt(r.clockOutTime)}'
                  '${r.workHours != null ? '  ·  ${r.workHours!.toStringAsFixed(1)}h' : ''}',
                  style: GoogleFonts.inter(fontSize: 12),
                ),
                trailing: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: statusColor.withValues(alpha: 0.12),
                    borderRadius: BorderRadius.circular(20),
                    border: Border.all(color: statusColor.withValues(alpha: 0.3)),
                  ),
                  child: Text(r.status[0].toUpperCase() + r.status.substring(1),
                      style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w700, color: statusColor)),
                ),
                dense: true,
              ),
            );
          },
        );
      },
    );
  }

  Color _statusColor(BuildContext context, String s) {
    switch (s.toLowerCase()) {
      case 'present': return AppColors.success;
      case 'late': return AppColors.warning;
      case 'absent': return Theme.of(context).colorScheme.error;
      default: return Theme.of(context).colorScheme.onSurfaceVariant;
    }
  }

  String _fmt(String? raw) {
    if (raw == null || raw.isEmpty) return '--:--';
    try {
      final dt = DateTime.parse(raw).toLocal();
      return '${dt.hour.toString().padLeft(2, '0')}:${dt.minute.toString().padLeft(2, '0')}';
    } catch (_) {
      return raw.length >= 5 ? raw.substring(0, 5) : raw;
    }
  }

  String _formatDate(String raw) {
    try {
      final dt = DateTime.parse(raw);
      const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return '${m[dt.month - 1]} ${dt.day}, ${dt.year}';
    } catch (_) {
      return raw;
    }
  }
}
