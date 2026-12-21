import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import '../models/attendance_views.dart';

/// Icon and colour of each kind of day (same meaning as on the web).
({IconData icon, Color color}) dayKindStyle(BuildContext context, DayKind kind) {
  final scheme = Theme.of(context).colorScheme;
  return switch (kind) {
    DayKind.present => (icon: Icons.check_circle_rounded, color: AppColors.success),
    DayKind.late => (icon: Icons.schedule_rounded, color: AppColors.warning),
    DayKind.early => (icon: Icons.logout_rounded, color: AppColors.warning),
    DayKind.lateEarly => (icon: Icons.warning_amber_rounded, color: scheme.error),
    DayKind.missedIn => (icon: Icons.login_rounded, color: scheme.secondary),
    DayKind.missedOut => (icon: Icons.radio_button_unchecked_rounded, color: scheme.secondary),
    DayKind.absent => (icon: Icons.cancel_rounded, color: scheme.error),
    DayKind.excused => (icon: Icons.verified_user_rounded, color: scheme.primary),
    DayKind.leave => (icon: Icons.flight_rounded, color: scheme.primary),
    DayKind.off => (icon: Icons.event_busy_rounded, color: scheme.onSurfaceVariant),
    DayKind.scheduled => (icon: Icons.radio_button_unchecked_rounded, color: scheme.outlineVariant),
  };
}

class AttendanceLegend extends StatelessWidget {
  const AttendanceLegend({super.key});

  @override
  Widget build(BuildContext context) {
    return Wrap(
      spacing: 12,
      runSpacing: 6,
      children: [
        for (final kind in DayKind.values)
          Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(dayKindStyle(context, kind).icon, size: 14, color: dayKindStyle(context, kind).color),
            const SizedBox(width: 4),
            Text(dayKindLabels[kind]!, style: GoogleFonts.inter(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
          ]),
      ],
    );
  }
}

/// Employees as rows, the days of the month as columns (scrolling sideways together), an icon a day.
class AttendanceMonthGrid extends StatelessWidget {
  final List<EmployeeMonth> employees;
  final int year;
  final int month;
  const AttendanceMonthGrid({super.key, required this.employees, required this.year, required this.month});

  static const double _row = 40, _cell = 30, _name = 120;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final days = monthDays(year, month);
    final today = DateTime.now().toIso8601String().substring(0, 10);
    final nameStyle = GoogleFonts.inter(fontSize: 12, fontWeight: FontWeight.w600);
    return ListView(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 24),
      children: [
        const AttendanceLegend(),
        const SizedBox(height: 12),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
            width: _name,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(height: _row, child: Align(alignment: Alignment.centerLeft, child: Text('Employee', style: nameStyle))),
              for (final e in employees)
                SizedBox(height: _row, child: Align(alignment: Alignment.centerLeft, child: Text(e.name, style: nameStyle, overflow: TextOverflow.ellipsis))),
            ]),
          ),
          Expanded(
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  for (final d in days)
                    Container(
                      width: _cell,
                      height: _row,
                      color: d.weekend ? scheme.surfaceContainerHighest : null,
                      alignment: Alignment.center,
                      child: Text('${d.weekday}\n${d.day}', textAlign: TextAlign.center,
                          style: GoogleFonts.inter(fontSize: 10, fontWeight: d.date == today ? FontWeight.w800 : FontWeight.w500, color: d.date == today ? scheme.primary : scheme.onSurfaceVariant)),
                    ),
                  SizedBox(width: 90, height: _row, child: Center(child: Text('W · L · E · A', style: GoogleFonts.inter(fontSize: 10, fontWeight: FontWeight.w600)))),
                ]),
                for (final e in employees)
                  Row(children: [
                    for (final d in days)
                      Container(
                        width: _cell,
                        height: _row,
                        color: d.weekend ? scheme.surfaceContainerHighest : null,
                        alignment: Alignment.center,
                        child: e.byDay[d.date] == null
                            ? Text('·', style: TextStyle(color: scheme.outlineVariant))
                            : Tooltip(
                                message: '${d.date}: ${dayKindLabels[dayKindOf(e.byDay[d.date]!)]}'
                                    '${e.byDay[d.date]!.punctualityText != null ? ' · ${e.byDay[d.date]!.punctualityText}' : ''}',
                                child: Icon(dayKindStyle(context, dayKindOf(e.byDay[d.date]!)).icon, size: 18,
                                    color: dayKindStyle(context, dayKindOf(e.byDay[d.date]!)).color),
                              ),
                      ),
                    SizedBox(
                      width: 90,
                      height: _row,
                      child: Center(child: Text('${e.worked} · ${e.late} · ${e.early} · ${e.absent}', style: GoogleFonts.inter(fontSize: 11))),
                    ),
                  ]),
              ]),
            ),
          ),
        ]),
        if (employees.isEmpty)
          Padding(padding: const EdgeInsets.all(24), child: Center(child: Text('No records this month', style: GoogleFonts.inter(color: scheme.onSurfaceVariant)))),
      ],
    );
  }
}

/// Totals per employee for the month, most late minutes first.
class AttendanceSummaryList extends StatelessWidget {
  final List<EmployeeMonth> employees;
  const AttendanceSummaryList({super.key, required this.employees});

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final sorted = [...employees]..sort((a, b) => b.lateMinutes != a.lateMinutes ? b.lateMinutes.compareTo(a.lateMinutes) : a.name.compareTo(b.name));
    if (sorted.isEmpty) {
      return Center(child: Text('No records this month', style: GoogleFonts.inter(color: scheme.onSurfaceVariant)));
    }
    Widget chip(String label, String value, Color color) => Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
          decoration: BoxDecoration(color: color.withValues(alpha: 0.12), borderRadius: BorderRadius.circular(12)),
          child: Text('$label $value', style: GoogleFonts.inter(fontSize: 11, fontWeight: FontWeight.w600, color: color)),
        );
    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
      itemCount: sorted.length,
      itemBuilder: (ctx, i) {
        final e = sorted[i];
        return Card(
          margin: const EdgeInsets.only(bottom: 8),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(e.name, style: GoogleFonts.inter(fontWeight: FontWeight.w600, fontSize: 14)),
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                chip('Worked', '${e.worked}', scheme.primary),
                chip('On time', '${e.onTime}', AppColors.success),
                chip('Late', '${e.late} (${e.lateMinutes}m)', AppColors.warning),
                chip('Early out', '${e.early} (${e.earlyMinutes}m)', AppColors.warning),
                chip('Absent', '${e.absent}', scheme.error),
                if (e.excused > 0) chip('Excused', '${e.excused}', scheme.primary),
                if (e.missed > 0) chip('Missed punches', '${e.missed}', scheme.secondary),
                chip('Hours', e.hours.toStringAsFixed(1), scheme.onSurfaceVariant),
              ]),
            ]),
          ),
        );
      },
    );
  }
}
