import 'package:flutter/material.dart';

const Map<String, String> _moduleIconMap = {
  'hrms': 'hrms',
  'pms': 'pms',
  'products': 'products',
  'inventory': 'inventory',
  'purchasing': 'purchase',
  'sales': 'sales',
  'crm': 'crm',
  'pos': 'pos',
  'accounting': 'accounting',
  'fleet': 'fleet',
  'ai': 'ai_intelligence',
  'system': 'system_core',
  'manufacturing': 'manufacturing_mrp',
  'ecommerce': 'online_store',
  'voip': 'voip_contact_center',
  'delivery': 'delivery_logistics',
  'fixed_assets': 'assets',
  'eims': 'eims',
  'expenses': 'expenses',
  'approvals': 'approvals',
  'benefits': 'benefits',
  'onboarding': 'onboarding',
  'self_service': 'self_service',
  'training': 'training_lms',
  'surveys': 'surveys',
  'reviews': 'reviews',
  'grievances': 'grievances',
  'documents': 'document_vault',
  'national_id': 'national_id_fayda',
  'developer_api': 'developer_api',
  'import_export': 'import_export',
  'localization': 'localization',
  'notifications': 'notifications',
  'printing': 'printing',
  'subscriptions': 'subscriptions',
  'mcp_ai': 'mcp_ai',
  'in_context_actions': 'in_context_actions',
  'quality': 'quality_guardrails',
  'activity': 'activity_timeline',
  'communications': 'unified_comms',
  'iot': 'iot_hub',
  'packaging': 'packaging',
  'agriculture': 'agriculture',
  'ui_ux': 'ui_ux',
};

String? getModuleIconAsset(String key) {
  final filename = _moduleIconMap[key];
  return filename != null ? 'assets/module_icons/$filename.webp' : null;
}

class ModuleIcon extends StatelessWidget {
  final String moduleKey;
  final double size;
  final String? semanticLabel;
  final IconData? fallbackIcon;

  const ModuleIcon({
    super.key,
    required this.moduleKey,
    this.size = 48,
    this.semanticLabel,
    this.fallbackIcon,
  });

  @override
  Widget build(BuildContext context) {
    final assetPath = getModuleIconAsset(moduleKey);
    if (assetPath == null) {
      return SizedBox(
        width: size,
        height: size,
        child: fallbackIcon != null
            ? Icon(fallbackIcon, size: size * 0.5, color: Theme.of(context).colorScheme.onSurfaceVariant)
            : const SizedBox.shrink(),
      );
    }

    return ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.22),
      child: Image.asset(
        assetPath,
        width: size,
        height: size,
        cacheWidth: (size * 2).toInt(),
        semanticLabel: semanticLabel,
        errorBuilder: (_, _, _) => SizedBox(
          width: size,
          height: size,
          child: fallbackIcon != null
              ? Icon(fallbackIcon, size: size * 0.5, color: Theme.of(context).colorScheme.onSurfaceVariant)
              : const SizedBox.shrink(),
        ),
      ),
    );
  }
}
