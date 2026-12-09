import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../providers/calendar_preference_provider.dart';
import '../utils/dual_calendar.dart';

/// The app's date picker (featureslist §26): the month in the user's calendar with the other
/// calendar's day under every day, and a switch to browse the other calendar. Same parameters as
/// Flutter's showDatePicker, so screens only change the name.
Future<DateTime?> showAppDatePicker({
  required BuildContext context,
  DateTime? initialDate,
  required DateTime firstDate,
  required DateTime lastDate,
  String? helpText,
  TransitionBuilder? builder,
}) {
  CalendarKind calendar = CalendarKind.gregorian;
  try {
    final container = ProviderScope.containerOf(context, listen: false);
    calendar = container.read(calendarPreferenceProvider);
    container.read(calendarPreferenceProvider.notifier).load();
  } catch (_) {
    // Outside a ProviderScope (some tests): Gregorian first.
  }
  final dialog = DualDatePickerDialog(
    initialDate: initialDate,
    firstDate: firstDate,
    lastDate: lastDate,
    calendar: calendar,
    helpText: helpText,
  );
  return showDialog<DateTime>(
    context: context,
    builder: (ctx) => builder == null ? dialog : builder(ctx, dialog),
  );
}

class DualDatePickerDialog extends StatefulWidget {
  final DateTime? initialDate;
  final DateTime firstDate;
  final DateTime lastDate;
  final CalendarKind calendar;
  final String? helpText;

  const DualDatePickerDialog({
    super.key,
    this.initialDate,
    required this.firstDate,
    required this.lastDate,
    required this.calendar,
    this.helpText,
  });

  @override
  State<DualDatePickerDialog> createState() => _DualDatePickerDialogState();
}

class _DualDatePickerDialogState extends State<DualDatePickerDialog> {
  late CalendarKind _view = widget.calendar;
  late DateTime? _selected = widget.initialDate == null ? null : dateOnly(widget.initialDate!);
  late ({int year, int month}) _ym = monthOf(widget.calendar, _selected ?? _clampedToday());

  DateTime _clampedToday() {
    final t = dateOnly(DateTime.now());
    if (t.isBefore(widget.firstDate)) return dateOnly(widget.firstDate);
    if (t.isAfter(widget.lastDate)) return dateOnly(widget.lastDate);
    return t;
  }

  void _switch(CalendarKind k) => setState(() {
        _view = k;
        _ym = monthOf(k, _selected ?? _clampedToday());
      });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final grid = monthGrid(_view, _ym.year, _ym.month);
    final title = monthTitle(_view, _ym.year, _ym.month);
    final today = dateOnly(DateTime.now());
    final shown = _selected == null ? null : formatBoth(_selected!, widget.calendar);

    return Dialog(
      insetPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 24),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 380),
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(12, 16, 12, 8),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(widget.helpText ?? 'Select date', style: Theme.of(context).textTheme.labelLarge),
              const SizedBox(height: 4),
              Text(shown?.primary ?? '—', style: Theme.of(context).textTheme.titleLarge),
              if (shown != null) Text(shown.secondary, style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 13)),
              const SizedBox(height: 10),
              SegmentedButton<CalendarKind>(
                segments: const [
                  ButtonSegment(value: CalendarKind.gregorian, label: Text('Gregorian')),
                  ButtonSegment(value: CalendarKind.ethiopian, label: Text('ኢትዮጵያ')),
                ],
                selected: {_view},
                showSelectedIcon: false,
                onSelectionChanged: (s) => _switch(s.first),
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  IconButton(
                    tooltip: 'Previous month',
                    icon: const Icon(Icons.chevron_left),
                    onPressed: () => setState(() => _ym = shiftMonth(_view, _ym.year, _ym.month, -1)),
                  ),
                  Expanded(
                    child: Column(
                      children: [
                        Text(title.main, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 15)),
                        Text(title.other, style: TextStyle(color: scheme.onSurfaceVariant, fontSize: 12)),
                      ],
                    ),
                  ),
                  IconButton(
                    tooltip: 'Next month',
                    icon: const Icon(Icons.chevron_right),
                    onPressed: () => setState(() => _ym = shiftMonth(_view, _ym.year, _ym.month, 1)),
                  ),
                ],
              ),
              Row(
                children: [
                  for (final w in weekdayLabels[_view]!)
                    Expanded(child: Center(child: Text(w, style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant)))),
                ],
              ),
              const SizedBox(height: 4),
              GridView.count(
                crossAxisCount: 7,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                childAspectRatio: 1.1,
                children: [
                  for (var i = 0; i < grid.lead; i++) const SizedBox.shrink(),
                  for (final c in grid.days) _dayButton(c, scheme, today),
                ],
              ),
              Row(
                children: [
                  TextButton(
                    onPressed: withinRange(today, widget.firstDate, widget.lastDate) ? () => Navigator.pop(context, today) : null,
                    child: const Text('Today'),
                  ),
                  const Spacer(),
                  TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
                  FilledButton(
                    onPressed: _selected == null ? null : () => Navigator.pop(context, _selected),
                    child: const Text('OK'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _dayButton(DayCell c, ColorScheme scheme, DateTime today) {
    final enabled = withinRange(c.date, widget.firstDate, widget.lastDate);
    final selected = _selected != null && c.date == _selected;
    final isToday = c.date == today;
    final fg = selected ? scheme.onPrimary : (enabled ? scheme.onSurface : scheme.onSurface.withValues(alpha: 0.3));
    return Tooltip(
      message: c.label,
      child: Semantics(
        button: true,
        selected: selected,
        label: c.label,
        child: InkWell(
          borderRadius: BorderRadius.circular(8),
          onTap: enabled ? () => setState(() => _selected = c.date) : null,
          child: Container(
            margin: const EdgeInsets.all(1.5),
            decoration: BoxDecoration(
              color: selected ? scheme.primary : null,
              borderRadius: BorderRadius.circular(8),
              border: isToday && !selected ? Border.all(color: scheme.primary) : null,
            ),
            alignment: Alignment.center,
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text('${c.day}', style: TextStyle(fontSize: 14, color: fg)),
                Text(
                  c.otherMonth != null ? '${c.otherMonth} ${c.otherDay}' : '${c.otherDay}',
                  maxLines: 1,
                  overflow: TextOverflow.fade,
                  softWrap: false,
                  style: TextStyle(fontSize: 9, color: selected ? scheme.onPrimary.withValues(alpha: 0.8) : scheme.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// "My calendar" on the Profile screen: Gregorian or Ethiopian first, saved for the user everywhere.
class CalendarPreferenceTile extends ConsumerWidget {
  const CalendarPreferenceTile({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final calendar = ref.watch(calendarPreferenceProvider);
    final today = formatBoth(DateTime.now(), calendar);
    return ListTile(
      leading: Icon(Icons.calendar_month_outlined, color: Theme.of(context).colorScheme.primary),
      title: const Text('My calendar'),
      subtitle: Text('${calendar == CalendarKind.gregorian ? 'Gregorian' : 'Ethiopian'} first · ${today.primary} (${today.secondary})'),
      trailing: const Icon(Icons.chevron_right),
      onTap: () => showModalBottomSheet<void>(
        context: context,
        builder: (sheetContext) => SafeArea(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const ListTile(
                title: Text('My calendar', style: TextStyle(fontWeight: FontWeight.w600)),
                subtitle: Text('Dates show and are picked in this calendar first; the other is always beside it.'),
              ),
              for (final k in CalendarKind.values)
                ListTile(
                  leading: Icon(k == calendar ? Icons.radio_button_checked : Icons.radio_button_unchecked),
                  title: Text(k == CalendarKind.gregorian ? 'Gregorian (G.C.)' : 'የኢትዮጵያ ዘመን አቆጣጠር (E.C.)'),
                  subtitle: Text(formatBoth(DateTime.now(), k).primary),
                  onTap: () async {
                    Navigator.pop(sheetContext);
                    try {
                      await ref.read(calendarPreferenceProvider.notifier).set(k);
                    } catch (_) {
                      if (context.mounted) {
                        ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Could not save the calendar; try again.')));
                      }
                    }
                  },
                ),
            ],
          ),
        ),
      ),
    );
  }
}
