import 'package:flutter/material.dart';

import '../models/manufacturing_order.dart';
import '../models/work_order.dart';
import '../models/quality_check.dart';
import '../services/manufacturing_service.dart';

// ── State Badges ─────────────────────────────────────────────────

Color _moStateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'draft' => cs.outlineVariant,
    'confirmed' => cs.primary,
    'planned' => cs.tertiary,
    'in_progress' => cs.secondary,
    'to_close' => Colors.orange,
    'done' => Colors.green,
    'cancelled' => cs.error,
    _ => cs.outlineVariant,
  };
}

class MoStateBadge extends StatelessWidget {
  final String state;

  const MoStateBadge({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    final label = moStates[state] ?? state;
    final color = _moStateColor(context, state);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
      ),
    );
  }
}

Color _woStateColor(BuildContext context, String state) {
  final cs = Theme.of(context).colorScheme;
  return switch (state) {
    'pending' => cs.outlineVariant,
    'ready' => cs.primary,
    'in_progress' => cs.secondary,
    'done' => Colors.green,
    'cancelled' => cs.error,
    _ => cs.outlineVariant,
  };
}

class WoStateBadge extends StatelessWidget {
  final String state;

  const WoStateBadge({super.key, required this.state});

  @override
  Widget build(BuildContext context) {
    final label = woStates[state] ?? state;
    final color = _woStateColor(context, state);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
      ),
    );
  }
}

Color _qcResultColor(BuildContext context, String result) {
  final cs = Theme.of(context).colorScheme;
  return switch (result) {
    'pass' => Colors.green,
    'fail' => cs.error,
    'warning' => Colors.orange,
    _ => cs.outlineVariant,
  };
}

class QcResultBadge extends StatelessWidget {
  final String result;

  const QcResultBadge({super.key, required this.result});

  @override
  Widget build(BuildContext context) {
    final label = qualityCheckStates[result] ?? result;
    final color = _qcResultColor(context, result);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.15),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: color.withValues(alpha: 0.4)),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: color),
      ),
    );
  }
}

// ── MO Card ──────────────────────────────────────────────────────

class MoCard extends StatelessWidget {
  final ManufacturingOrder order;
  final VoidCallback? onTap;

  const MoCard({super.key, required this.order, this.onTap});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Card(
      margin: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      order.reference,
                      style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14),
                    ),
                  ),
                  MoStateBadge(state: order.state),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                order.productName,
                style: TextStyle(color: cs.onSurfaceVariant),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 8),
              Row(
                children: [
                  _InfoChip(
                    icon: Icons.inventory_2_outlined,
                    label: '${_qty(order.producedQty)} / ${_qty(order.quantity)} ${order.unitLabel ?? ''}',
                  ),
                  if (order.workOrderCount > 0)
                    Padding(
                      padding: const EdgeInsets.only(left: 12),
                      child: _InfoChip(
                        icon: Icons.build_outlined,
                        label: '${order.workOrderCount} WO',
                      ),
                    ),
                  if (order.priority > 0)
                    Padding(
                      padding: const EdgeInsets.only(left: 12),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          for (var i = 0; i < order.priority.clamp(0, 3); i++)
                            Icon(Icons.star, size: 14, color: Colors.amber),
                        ],
                      ),
                    ),
                ],
              ),
              if (order.progress > 0 && order.state != 'done') ...[
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(4),
                  child: LinearProgressIndicator(
                    value: order.progress,
                    minHeight: 4,
                    backgroundColor: cs.outlineVariant.withValues(alpha: 0.3),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _InfoChip extends StatelessWidget {
  final IconData icon;
  final String label;

  const _InfoChip({required this.icon, required this.label});

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14, color: cs.onSurfaceVariant),
        const SizedBox(width: 4),
        Text(label, style: TextStyle(fontSize: 12, color: cs.onSurfaceVariant)),
      ],
    );
  }
}

// ── Error view ───────────────────────────────────────────────────

class ManufacturingErrorView extends StatelessWidget {
  final Object error;
  final VoidCallback? onRetry;

  const ManufacturingErrorView({super.key, required this.error, this.onRetry});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.all(24),
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(Icons.error_outline, size: 48, color: Theme.of(context).colorScheme.error),
          const SizedBox(height: 12),
          Text(
            error is ManufacturingApiException
                ? (error as ManufacturingApiException).message
                : error.toString(),
            textAlign: TextAlign.center,
          ),
          if (onRetry != null) ...[
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh),
              label: const Text('Retry'),
            ),
          ],
        ],
      ),
    );
  }
}

// ── Helpers ──────────────────────────────────────────────────────

/// "12" / "12.5" — quantities without trailing zeros.
String _qty(double v) =>
    v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '');

void showMfgSnack(BuildContext context, String message, {bool error = false}) {
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Text(message),
      backgroundColor: error ? Theme.of(context).colorScheme.error : null,
      behavior: SnackBarBehavior.floating,
    ),
  );
}

// ── Section title reuse ──────────────────────────────────────────

class MfgSectionTitle extends StatelessWidget {
  final String title;
  final IconData? icon;

  const MfgSectionTitle(this.title, {super.key, this.icon});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 20, bottom: 8),
      child: Row(
        children: [
          if (icon != null) ...[
            Icon(icon, size: 18, color: Theme.of(context).colorScheme.primary),
            const SizedBox(width: 6),
          ],
          Text(
            title,
            style: Theme.of(context)
                .textTheme
                .titleSmall
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}
