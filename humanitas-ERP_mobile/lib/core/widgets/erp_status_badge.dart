import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';

enum ERPStatusType {
  active,
  approved,
  completed,
  paid,
  pending,
  inProgress,
  draft,
  inactive,
  rejected,
  cancelled,
  overdue,
  lowStock,
}

class ERPStatusBadge extends StatelessWidget {
  final String status;
  final String? label;
  final bool showDot;

  const ERPStatusBadge({
    super.key,
    required this.status,
    this.label,
    this.showDot = true,
  });

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;

    final norm = status.toLowerCase().replaceAll(RegExp(r'[\s-]'), '_');
    Color bg;
    Color fg;

    switch (norm) {
      case 'active':
      case 'approved':
      case 'completed':
      case 'paid':
        bg = Colors.green.withValues(alpha: 0.15);
        fg = AppColors.success;
        break;
      case 'pending':
      case 'in_progress':
      case 'partial':
      case 'open':
        bg = Colors.amber.withValues(alpha: 0.15);
        fg = AppColors.warning;
        break;
      case 'rejected':
      case 'cancelled':
      case 'overdue':
      case 'unpaid':
      case 'low_stock':
        bg = scheme.error.withValues(alpha: 0.15);
        fg = scheme.error;
        break;
      default:
        bg = scheme.surfaceContainerHighest;
        fg = scheme.onSurfaceVariant;
    }

    final displayText = label ??
        status
            .replaceAll('_', ' ')
            .split(' ')
            .map((w) => w.isNotEmpty
                ? '${w[0].toUpperCase()}${w.substring(1)}'
                : '')
            .join(' ');

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (showDot) ...[
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(
                color: fg,
                shape: BoxShape.circle,
              ),
            ),
            const SizedBox(width: 5),
          ],
          Text(
            displayText,
            style: TextStyle(
              color: fg,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
      ),
    );
  }
}
