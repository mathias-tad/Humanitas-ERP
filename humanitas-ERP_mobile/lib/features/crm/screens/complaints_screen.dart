import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../../../core/widgets/dual_date_picker.dart';
import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../repositories/crm_repository.dart';
import '../widgets/crm_common.dart';

// ── Permissions ───────────────────────────────────────────────────────────

const _viewComplaints = 'view_crm_complaints';
const _createComplaints = 'create_crm_complaints';
const _editComplaints = 'edit_crm_complaints';

// ── Helpers ───────────────────────────────────────────────────────────────

final _dateFmt = DateFormat('d MMM y');

Color _priorityColor(String priority) => switch (priority) {
      'low' => Colors.grey,
      'medium' => Colors.blue,
      'high' => Colors.orange,
      'urgent' => Colors.red,
      _ => Colors.grey,
    };

IconData _priorityIcon(String priority) => switch (priority) {
      'low' => Icons.arrow_downward,
      'medium' => Icons.remove,
      'high' => Icons.arrow_upward,
      'urgent' => Icons.priority_high,
      _ => Icons.remove,
    };

Color _statusColor(BuildContext context, String status) => switch (status) {
      'open' => Theme.of(context).colorScheme.primary,
      'in_progress' => AppColors.warning,
      'resolved' => AppColors.success,
      'closed' => Theme.of(context).colorScheme.onSurfaceVariant,
      'reopened' => Theme.of(context).colorScheme.error,
      _ => Theme.of(context).colorScheme.onSurfaceVariant,
    };

// ── Main screen ───────────────────────────────────────────────────────────

/// CRM Complaints list with summary, filters and paged loading.
class ComplaintsScreen extends ConsumerStatefulWidget {
  const ComplaintsScreen({super.key});

  @override
  ConsumerState<ComplaintsScreen> createState() => _ComplaintsScreenState();
}

class _ComplaintsScreenState extends ConsumerState<ComplaintsScreen> {
  String? _status;
  String? _priority;
  String? _q;
  String? _requestType;
  bool _searching = false;
  Timer? _debounce;
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _debounce?.cancel();
    _searchController.dispose();
    super.dispose();
  }

  ({String? status, String? priority, String? q, String? requestType}) get _filter =>
      (status: _status, priority: _priority, q: _q, requestType: _requestType);

  void _onSearch(String text) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 300), () {
      if (mounted) setState(() => _q = text.isEmpty ? null : text);
    });
  }

  Future<void> _refresh() async {
    ref.invalidate(complaintSummaryProvider);
    await ref.read(complaintPagesProvider(_filter).notifier).refresh();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final summary = ref.watch(complaintSummaryProvider(_requestType)).asData?.value;
    final list = ref.watch(complaintPagesProvider(_filter));

    return Scaffold(
      appBar: AppBar(
        title: _searching
            ? TextField(
                controller: _searchController,
                autofocus: true,
                decoration: const InputDecoration(
                  hintText: 'Search complaints...',
                  border: InputBorder.none,
                ),
                onChanged: _onSearch,
              )
            : const Text('Complaints'),
        actions: [
          IconButton(
            tooltip: _searching ? 'Close search' : 'Search',
            icon: Icon(_searching ? Icons.close : Icons.search),
            onPressed: () {
              setState(() {
                if (_searching) {
                  _searchController.clear();
                  _q = null;
                }
                _searching = !_searching;
              });
            },
          ),
        ],
      ),
      floatingActionButton: auth.hasPermission(_createComplaints)
          ? FloatingActionButton.extended(
              heroTag: 'crm-complaint',
              onPressed: () => _openCreateForm(context),
              icon: const Icon(Icons.add),
              label: const Text('New complaint'),
            )
          : null,
      body: Column(
        children: [
          // ── Request type filter ──
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 0),
            child: Row(children: [
              for (final rt in [
                (null, 'All'),
                ('complaint', 'Complaints'),
                ('service_request', 'Service Requests'),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text(rt.$2),
                    selected: _requestType == rt.$1,
                    onSelected: (_) => setState(() => _requestType = rt.$1),
                  ),
                ),
            ]),
          ),
          // ── Summary cards ──
          if (summary != null)
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 4),
              child: Row(children: [
                _SummaryCard(label: 'Open', value: '${summary.open}', color: Theme.of(context).colorScheme.primary),
                _SummaryCard(label: 'In Progress', value: '${summary.inProgress}', color: AppColors.warning),
                _SummaryCard(label: 'Resolved', value: '${summary.resolved}', color: AppColors.success),
                _SummaryCard(
                  label: 'Avg Rating',
                  value: summary.avgSatisfaction > 0 ? summary.avgSatisfaction.toStringAsFixed(1) : '--',
                  color: AppColors.primary,
                ),
              ]),
            ),
          // ── Status filter chips ──
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(children: [
              for (final s in [
                (null, 'All'),
                ('open', 'Open'),
                ('in_progress', 'In Progress'),
                ('resolved', 'Resolved'),
                ('closed', 'Closed'),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text(s.$2),
                    selected: _status == s.$1,
                    onSelected: (_) => setState(() => _status = s.$1),
                  ),
                ),
            ]),
          ),
          // ── Priority filter chips ──
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 2, 12, 4),
            child: Row(children: [
              for (final p in [
                (null, 'All priorities'),
                ('low', 'Low'),
                ('medium', 'Medium'),
                ('high', 'High'),
                ('urgent', 'Urgent'),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text(p.$2),
                    selected: _priority == p.$1,
                    onSelected: (_) => setState(() => _priority = p.$1),
                  ),
                ),
            ]),
          ),
          // ── List ──
          Expanded(
            child: RefreshIndicator(
              onRefresh: _refresh,
              child: list.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [
                  CrmErrorView(error: e, onRetry: () => ref.invalidate(complaintPagesProvider(_filter))),
                ]),
                data: (page) {
                  if (page.items.isEmpty) {
                    return ListView(children: const [
                      SizedBox(height: 80),
                      Center(child: Text('No complaints here.')),
                    ]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 96),
                    itemCount: page.items.length + 1,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == page.items.length) {
                        return CrmListFooter(
                          hasMore: page.hasMore,
                          shown: page.items.length,
                          total: page.total,
                          noun: 'complaint',
                          onLoadMore: () => ref.read(complaintPagesProvider(_filter).notifier).loadMore(),
                        );
                      }
                      final c = page.items[i];
                      return ListTile(
                        leading: Icon(
                          _priorityIcon(c.priority),
                          color: _priorityColor(c.priority),
                        ),
                        title: Text(c.subject, overflow: TextOverflow.ellipsis),
                        subtitle: Row(
                          children: [
                            Text('${c.code} '),
                            CrmTag(
                              complaintStatusLabel[c.status] ?? c.status,
                              color: _statusColor(context, c.status),
                            ),
                            if (c.assignedToName != null) ...[
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  ' ${c.assignedToName}',
                                  overflow: TextOverflow.ellipsis,
                                  style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                                ),
                              ),
                            ],
                          ],
                        ),
                        trailing: c.createdAt != null
                            ? Text(
                                _dateFmt.format(c.createdAt!),
                                style: TextStyle(
                                  fontSize: 12,
                                  color: Theme.of(context).colorScheme.onSurfaceVariant,
                                ),
                              )
                            : null,
                        onTap: () => _openDetail(context, c),
                      );
                    },
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }

  void _openDetail(BuildContext context, CrmComplaint complaint) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _ComplaintDetailSheet(complaint: complaint),
    );
  }

  Future<void> _openCreateForm(BuildContext context) async {
    final created = await Navigator.of(context).push<CrmComplaint>(
      MaterialPageRoute(builder: (_) => const _ComplaintFormPage()),
    );
    if (created != null) invalidateCrm(ref);
  }
}

// ── Summary card ──────────────────────────────────────────────────────────

class _SummaryCard extends StatelessWidget {
  final String label;
  final String value;
  final Color color;

  const _SummaryCard({required this.label, required this.value, required this.color});

  @override
  Widget build(BuildContext context) => Card(
        margin: const EdgeInsets.symmetric(horizontal: 4),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(value, style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: color)),
              const SizedBox(height: 2),
              Text(label, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            ],
          ),
        ),
      );
}

// ── Detail bottom sheet ───────────────────────────────────────────────────

class _ComplaintDetailSheet extends ConsumerStatefulWidget {
  final CrmComplaint complaint;

  const _ComplaintDetailSheet({required this.complaint});

  @override
  ConsumerState<_ComplaintDetailSheet> createState() => _ComplaintDetailSheetState();
}

class _ComplaintDetailSheetState extends ConsumerState<_ComplaintDetailSheet> {
  late CrmComplaint _c = widget.complaint;
  bool _busy = false;

  Future<void> _run(Future<void> Function() action, String done) async {
    setState(() => _busy = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      await action();
      invalidateCrm(ref);
      navigator.pop();
      messenger.showSnackBar(SnackBar(content: Text(done)));
    } catch (e) {
      if (!mounted) return;
      setState(() => _busy = false);
      crmSnack(context, e.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final repo = ref.read(crmRepositoryProvider);
    final canEdit = auth.hasPermission(_editComplaints) && _c.isActive;
    final theme = Theme.of(context);

    return DraggableScrollableSheet(
      initialChildSize: 0.7,
      minChildSize: 0.4,
      maxChildSize: 0.95,
      expand: false,
      builder: (context, scrollController) => SingleChildScrollView(
        controller: scrollController,
        padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            // Handle
            Center(
              child: Container(
                width: 40, height: 4,
                margin: const EdgeInsets.only(bottom: 16),
                decoration: BoxDecoration(color: theme.colorScheme.onSurfaceVariant.withValues(alpha: 0.3), borderRadius: BorderRadius.circular(2)),
              ),
            ),
            // Subject
            Text(_c.subject, style: theme.textTheme.titleLarge),
            const SizedBox(height: 8),
            // Status + priority badges
            Wrap(spacing: 6, runSpacing: 6, children: [
              CrmTag(complaintStatusLabel[_c.status] ?? _c.status, color: _statusColor(context, _c.status)),
              CrmTag(complaintPriorityLabel[_c.priority] ?? _c.priority, color: _priorityColor(_c.priority)),
            ]),
            const SizedBox(height: 12),
            CrmRow('Code', _c.code),
            if (_c.description != null && _c.description!.isNotEmpty)
              CrmRow('Description', _c.description!),
            CrmRow('Contact', _c.contactName ?? '--'),
            CrmRow('Assigned to', _c.assignedToName ?? '--'),
            CrmRow('Due date', _c.dueDate ?? '--'),
            if (_c.resolutionNotes != null && _c.resolutionNotes!.isNotEmpty)
              CrmRow('Resolution', _c.resolutionNotes!),
            // Satisfaction rating (stars)
            if (_c.satisfactionRating != null) ...[
              const CrmSectionTitle('Satisfaction'),
              Row(children: [
                for (int i = 1; i <= 5; i++)
                  Icon(
                    i <= _c.satisfactionRating! ? Icons.star : Icons.star_border,
                    color: AppColors.warning,
                    size: 24,
                  ),
                const SizedBox(width: 8),
                Text('${_c.satisfactionRating}/5'),
              ]),
            ],
            if (_c.createdAt != null)
              CrmRow('Created', _dateFmt.format(_c.createdAt!)),
            // ── Action buttons ──
            if (canEdit && !_busy) ...[
              const SizedBox(height: 16),
              Wrap(spacing: 8, runSpacing: 8, children: [
                if (_c.status == 'open' || _c.status == 'in_progress' || _c.status == 'reopened')
                  FilledButton.icon(
                    onPressed: () => _showResolveSheet(context, repo),
                    icon: const Icon(Icons.check_circle_outline),
                    label: const Text('Resolve'),
                  ),
                if (_c.status == 'resolved')
                  FilledButton.icon(
                    onPressed: () => _run(() => repo.closeComplaint(_c.id), 'Complaint closed'),
                    icon: const Icon(Icons.lock_outline),
                    label: const Text('Close'),
                  ),
                if (_c.status == 'closed' || _c.status == 'resolved')
                  OutlinedButton.icon(
                    onPressed: () => _run(() => repo.reopenComplaint(_c.id), 'Complaint reopened'),
                    icon: const Icon(Icons.refresh),
                    label: const Text('Reopen'),
                  ),
                if (_c.status == 'resolved' && _c.satisfactionRating == null)
                  OutlinedButton.icon(
                    onPressed: () => _showRatingSheet(context, repo),
                    icon: const Icon(Icons.star_outline),
                    label: const Text('Rate'),
                  ),
              ]),
            ],
            if (_busy) ...[
              const SizedBox(height: 16),
              const Center(child: CircularProgressIndicator()),
            ],
            const SizedBox(height: 24),
          ],
        ),
      ),
    );
  }

  void _showResolveSheet(BuildContext context, CrmRepository repo) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _ResolveSheet(
        onResolve: (notes) => _run(
          () => repo.resolveComplaint(_c.id, resolutionNotes: notes),
          'Complaint resolved',
        ),
      ),
    );
  }

  void _showRatingSheet(BuildContext context, CrmRepository repo) {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _RatingSheet(
        onRate: (rating, comment) => _run(
          () => repo.rateComplaint(_c.id, rating: rating, comment: comment),
          'Rating submitted',
        ),
      ),
    );
  }
}

// ── Resolve sheet ─────────────────────────────────────────────────────────

class _ResolveSheet extends StatefulWidget {
  final Future<void> Function(String? notes) onResolve;

  const _ResolveSheet({required this.onResolve});

  @override
  State<_ResolveSheet> createState() => _ResolveSheetState();
}

class _ResolveSheetState extends State<_ResolveSheet> {
  final _notes = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      await widget.onResolve(_notes.text.isEmpty ? null : _notes.text);
      navigator.pop();
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Resolve complaint', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            TextField(
              controller: _notes,
              autofocus: true,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Resolution notes (optional)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: _saving ? null : _save,
              icon: const Icon(Icons.check),
              label: Text(_saving ? 'Resolving...' : 'Resolve'),
            ),
          ],
        ),
      );
}

// ── Rating sheet ──────────────────────────────────────────────────────────

class _RatingSheet extends StatefulWidget {
  final Future<void> Function(int rating, String? comment) onRate;

  const _RatingSheet({required this.onRate});

  @override
  State<_RatingSheet> createState() => _RatingSheetState();
}

class _RatingSheetState extends State<_RatingSheet> {
  int _rating = 0;
  final _comment = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_rating == 0) {
      crmSnack(context, 'Select a rating');
      return;
    }
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      await widget.onRate(_rating, _comment.text.isEmpty ? null : _comment.text);
      navigator.pop();
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.fromLTRB(16, 16, 16, 16 + MediaQuery.of(context).viewInsets.bottom),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Rate resolution', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                for (int i = 1; i <= 5; i++)
                  IconButton(
                    tooltip: '$i star${i == 1 ? '' : 's'}',
                    icon: Icon(
                      i <= _rating ? Icons.star : Icons.star_border,
                      color: AppColors.warning,
                      size: 36,
                    ),
                    onPressed: () => setState(() => _rating = i),
                  ),
              ],
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _comment,
              maxLines: 2,
              decoration: const InputDecoration(
                labelText: 'Comment (optional)',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 12),
            FilledButton.icon(
              onPressed: _saving ? null : _save,
              icon: const Icon(Icons.send),
              label: Text(_saving ? 'Submitting...' : 'Submit rating'),
            ),
          ],
        ),
      );
}

// ── Create form page ──────────────────────────────────────────────────────

class _ComplaintFormPage extends ConsumerStatefulWidget {
  const _ComplaintFormPage();

  @override
  ConsumerState<_ComplaintFormPage> createState() => _ComplaintFormPageState();
}

class _ComplaintFormPageState extends ConsumerState<_ComplaintFormPage> {
  final _subject = TextEditingController();
  final _description = TextEditingController();
  String _priority = 'medium';
  String? _dueDate;
  bool _saving = false;

  @override
  void dispose() {
    _subject.dispose();
    _description.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_subject.text.trim().isEmpty) {
      crmSnack(context, 'Subject is required');
      return;
    }
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      final body = <String, dynamic>{
        'subject': _subject.text.trim(),
        if (_description.text.trim().isNotEmpty) 'description': _description.text.trim(),
        'priority': _priority,
        if (_dueDate != null) 'due_date': _dueDate,
      };
      final created = await ref.read(crmRepositoryProvider).createComplaint(body);
      invalidateCrm(ref);
      navigator.pop(created);
      messenger.showSnackBar(const SnackBar(content: Text('Complaint created')));
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('New complaint')),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            TextField(
              controller: _subject,
              autofocus: true,
              decoration: const InputDecoration(
                labelText: 'Subject *',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _description,
              maxLines: 3,
              decoration: const InputDecoration(
                labelText: 'Description',
                border: OutlineInputBorder(),
              ),
            ),
            const SizedBox(height: 16),
            DropdownButtonFormField<String>(
              value: _priority,
              decoration: const InputDecoration(
                labelText: 'Priority',
                border: OutlineInputBorder(),
              ),
              items: [
                for (final e in complaintPriorityLabel.entries)
                  DropdownMenuItem(value: e.key, child: Text(e.value)),
              ],
              onChanged: (v) {
                if (v != null) setState(() => _priority = v);
              },
            ),
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: () async {
                final now = DateTime.now();
                final d = await showAppDatePicker(
                  context: context,
                  initialDate: _dueDate != null ? DateTime.tryParse(_dueDate!) ?? now.add(const Duration(days: 7)) : now.add(const Duration(days: 7)),
                  firstDate: now.subtract(const Duration(days: 30)),
                  lastDate: now.add(const Duration(days: 3 * 365)),
                );
                if (d != null) setState(() => _dueDate = ymd(d));
              },
              icon: const Icon(Icons.event_outlined),
              label: Text(_dueDate == null ? 'Due date (optional)' : 'Due: $_dueDate'),
            ),
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Creating...' : 'Create complaint'),
            ),
          ],
        ),
      );
}
