import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:intl/intl.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/crm_models.dart';
import '../providers/crm_providers.dart';
import '../widgets/crm_common.dart';
import 'crm_screen.dart';

final _dateFmt = DateFormat('d MMM y');

class FeedbackScreen extends ConsumerStatefulWidget {
  const FeedbackScreen({super.key});

  @override
  ConsumerState<FeedbackScreen> createState() => _FeedbackScreenState();
}

class _FeedbackScreenState extends ConsumerState<FeedbackScreen> {
  String? _typeFilter;

  ({String? feedbackType, String? contactId}) get _filter => (feedbackType: _typeFilter, contactId: null);

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final list = ref.watch(feedbackPagesProvider(_filter));
    final summary = ref.watch(feedbackSummaryProvider).asData?.value;

    return Scaffold(
      appBar: AppBar(title: const Text('Customer Feedback')),
      floatingActionButton: auth.hasPermission(CrmPerm.createFeedback)
          ? FloatingActionButton.extended(
              heroTag: 'crm-feedback',
              onPressed: () => _openSubmitForm(context),
              icon: const Icon(Icons.add),
              label: const Text('Submit'),
            )
          : null,
      body: Column(
        children: [
          // NPS summary card
          if (summary != null) _NpsSummary(summary: summary),

          // Type filter chips
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
            child: Row(children: [
              for (final t in [
                (null, 'All'),
                ...feedbackTypeLabel.entries.map((e) => (e.key, e.value)),
              ])
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: ChoiceChip(
                    label: Text(t.$2),
                    selected: _typeFilter == t.$1,
                    onSelected: (_) => setState(() => _typeFilter = t.$1 as String?),
                  ),
                ),
            ]),
          ),

          // List
          Expanded(
            child: RefreshIndicator(
              onRefresh: () async {
                ref.invalidate(feedbackSummaryProvider);
                await ref.read(feedbackPagesProvider(_filter).notifier).refresh();
              },
              child: list.when(
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (e, _) => ListView(children: [CrmErrorView(error: e, onRetry: () => ref.invalidate(feedbackPagesProvider(_filter)))]),
                data: (page) {
                  if (page.items.isEmpty) {
                    return ListView(children: const [SizedBox(height: 80), Center(child: Text('No feedback yet.'))]);
                  }
                  return ListView.separated(
                    padding: const EdgeInsets.only(bottom: 96),
                    itemCount: page.items.length + 1,
                    separatorBuilder: (_, _) => const Divider(height: 1),
                    itemBuilder: (context, i) {
                      if (i == page.items.length) {
                        return CrmListFooter(
                          hasMore: page.hasMore,
                          shown: page.items.length,
                          total: page.total,
                          noun: 'feedback',
                          onLoadMore: () => ref.read(feedbackPagesProvider(_filter).notifier).loadMore(),
                        );
                      }
                      return _FeedbackTile(feedback: page.items[i]);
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

  Future<void> _openSubmitForm(BuildContext context) async {
    final created = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => const _FeedbackFormPage()),
    );
    if (created == true) invalidateCrm(ref);
  }
}

class _NpsSummary extends StatelessWidget {
  final CrmFeedbackSummary summary;

  const _NpsSummary({required this.summary});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final nps = summary.nps;
    final npsColor = nps == null
        ? theme.colorScheme.onSurfaceVariant
        : nps >= 50
            ? AppColors.success
            : nps >= 0
                ? AppColors.warning
                : theme.colorScheme.error;

    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
      child: Row(children: [
        Expanded(
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text('${summary.total}', style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text('Total', style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant)),
              ]),
            ),
          ),
        ),
        Expanded(
          child: Card(
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                Text(
                  summary.avgScore > 0 ? summary.avgScore.toStringAsFixed(1) : '--',
                  style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 2),
                Text('Avg Score', style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant)),
              ]),
            ),
          ),
        ),
        if (nps != null)
          Expanded(
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Text('$nps', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: npsColor)),
                  const SizedBox(height: 2),
                  Text('NPS', style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant)),
                ]),
              ),
            ),
          ),
      ]),
    );
  }
}

class _FeedbackTile extends StatelessWidget {
  final CrmFeedback feedback;

  const _FeedbackTile({required this.feedback});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final typeLabel = feedbackTypeLabel[feedback.feedbackType] ?? feedback.feedbackType;
    return ListTile(
      leading: feedback.score != null
          ? CircleAvatar(
              radius: 18,
              backgroundColor: _scoreColor(feedback.score!).withValues(alpha: 0.15),
              child: Text('${feedback.score}', style: TextStyle(fontWeight: FontWeight.w700, color: _scoreColor(feedback.score!), fontSize: 14)),
            )
          : const CircleAvatar(radius: 18, child: Icon(Icons.feedback_outlined, size: 18)),
      title: Text(
        feedback.contactName ?? feedback.submittedByName ?? feedback.submittedByEmail ?? 'Anonymous',
        overflow: TextOverflow.ellipsis,
      ),
      subtitle: Row(children: [
        CrmTag(typeLabel, color: theme.colorScheme.primary),
        if (feedback.comment != null && feedback.comment!.isNotEmpty) ...[
          const SizedBox(width: 6),
          Flexible(child: Text(feedback.comment!, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall)),
        ],
      ]),
      trailing: feedback.createdAt != null
          ? Text(_dateFmt.format(feedback.createdAt!), style: TextStyle(fontSize: 12, color: theme.colorScheme.onSurfaceVariant))
          : null,
    );
  }

  Color _scoreColor(int score) {
    if (score >= 9) return AppColors.success;
    if (score >= 7) return AppColors.warning;
    return AppColors.error;
  }
}

// ── Submit feedback form ────────────────────────────────────────────────────

class _FeedbackFormPage extends ConsumerStatefulWidget {
  const _FeedbackFormPage();

  @override
  ConsumerState<_FeedbackFormPage> createState() => _FeedbackFormPageState();
}

class _FeedbackFormPageState extends ConsumerState<_FeedbackFormPage> {
  String _type = 'general';
  int _score = 7;
  final _comment = TextEditingController();
  final _name = TextEditingController();
  final _email = TextEditingController();
  bool _saving = false;

  @override
  void dispose() {
    _comment.dispose();
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    try {
      await ref.read(crmRepositoryProvider).submitFeedback(
        feedbackType: _type,
        score: _score,
        comment: _comment.text.trim(),
        submittedByName: _name.text.trim(),
        submittedByEmail: _email.text.trim(),
      );
      navigator.pop(true);
      messenger.showSnackBar(const SnackBar(content: Text('Feedback submitted')));
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      messenger.showSnackBar(SnackBar(content: Text(e.toString())));
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Submit Feedback')),
        body: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            DropdownButtonFormField<String>(
              value: _type,
              decoration: const InputDecoration(labelText: 'Type', border: OutlineInputBorder()),
              items: [for (final e in feedbackTypeLabel.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
              onChanged: (v) {
                if (v != null) setState(() => _type = v);
              },
            ),
            const SizedBox(height: 16),
            Text('Score: $_score', style: Theme.of(context).textTheme.titleSmall),
            Slider(
              value: _score.toDouble(),
              min: 0,
              max: 10,
              divisions: 10,
              label: '$_score',
              onChanged: (v) => setState(() => _score = v.round()),
            ),
            const SizedBox(height: 8),
            TextField(
              controller: _comment,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Comment (optional)', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _name,
              decoration: const InputDecoration(labelText: 'Submitted by (name)', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(labelText: 'Email (optional)', border: OutlineInputBorder()),
            ),
            const SizedBox(height: 24),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: Text(_saving ? 'Submitting...' : 'Submit feedback'),
            ),
          ],
        ),
      );
}
