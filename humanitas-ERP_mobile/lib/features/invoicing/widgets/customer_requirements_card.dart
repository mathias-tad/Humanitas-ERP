import 'package:flutter/material.dart';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../../contacts/models/contact_models.dart';
import '../../contacts/providers/contacts_providers.dart';
import '../../contacts/repositories/contacts_repository.dart';
import '../models/invoicing_models.dart';
import '../providers/invoicing_providers.dart';

/// MoR regions for the region picker; empty when they cannot be loaded (any region is then accepted here).
final morRegionsProvider = FutureProvider.autoDispose<List<MorCode>>((ref) async {
  try {
    return await ref.watch(invoicingRepositoryProvider).morRegions();
  } catch (_) {
    return const [];
  }
});

/// Under the customer of a quotation, invoice or POS ticket: what the transaction type needs from the
/// buyer (TIN, region, city) and the fields to fill it in right here (featureslist §29 and §39).
/// Sellers fill only empty fields (edit_missing_customer_details); someone who may edit contacts can
/// also replace a region MoR does not know.
class CustomerRequirementsCard extends ConsumerStatefulWidget {
  final Contact customer;
  final String transactionType;
  final ValueChanged<Contact> onUpdated;

  const CustomerRequirementsCard({super.key, required this.customer, required this.transactionType, required this.onUpdated});

  @override
  ConsumerState<CustomerRequirementsCard> createState() => _CustomerRequirementsCardState();
}

class _CustomerRequirementsCardState extends ConsumerState<CustomerRequirementsCard> {
  final _tin = TextEditingController();
  final _city = TextEditingController();
  String? _region;
  final _regionText = TextEditingController();
  bool _saving = false;

  @override
  void didUpdateWidget(covariant CustomerRequirementsCard old) {
    super.didUpdateWidget(old);
    if (old.customer.id != widget.customer.id) {
      _tin.clear();
      _city.clear();
      _regionText.clear();
      _region = null;
    }
  }

  @override
  void dispose() {
    _tin.dispose();
    _city.dispose();
    _regionText.dispose();
    super.dispose();
  }

  Future<void> _save(List<String> missing, bool canEdit) async {
    final body = <String, dynamic>{
      if (missing.contains('tin')) 'tin': _tin.text.trim(),
      if (missing.contains('region')) 'region': (_region ?? _regionText.text).trim(),
      if (missing.contains('city')) 'city': _city.text.trim(),
    };
    setState(() => _saving = true);
    final repo = ref.read(contactsRepositoryProvider);
    try {
      final saved = canEdit ? await repo.update(widget.customer.id, body) : await repo.completeCustomer(widget.customer.id, body);
      invalidateContacts(ref);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('${saved.name} now has what ${widget.transactionType} needs')));
      widget.onUpdated(saved);
    } on ContactsApiException catch (e) {
      if (mounted) ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message), backgroundColor: Theme.of(context).colorScheme.error));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final regions = ref.watch(morRegionsProvider).asData?.value ?? const <MorCode>[];
    final c = widget.customer;
    final missing = buyerMissing(widget.transactionType, tin: c.tin, region: c.region, city: c.city, regions: regions);
    if (missing.isEmpty) return const SizedBox.shrink();
    final canComplete = auth.hasPermission('edit_missing_customer_details');
    final canEdit = auth.hasPermission('edit_contacts');
    final unknownRegion = missing.contains('region') && (c.region ?? '').isNotEmpty && regions.isNotEmpty;
    final tinError = missing.contains('tin') ? tinProblem(_tin.text) : null;
    final ready = !_saving &&
        tinError == null &&
        (!missing.contains('tin') || _tin.text.trim().isNotEmpty) &&
        (!missing.contains('region') || (_region ?? _regionText.text).trim().isNotEmpty) &&
        (!missing.contains('city') || _city.text.trim().isNotEmpty);

    return Card(
      color: Colors.amber.withValues(alpha: 0.08),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8), side: BorderSide(color: Colors.amber.withValues(alpha: 0.5))),
      child: Padding(
        padding: const EdgeInsets.all(12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.warning_amber_rounded, color: AppColors.warning, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${buyerNeedsText(widget.transactionType, missing)}${unknownRegion ? ' “${c.region}” is not a region MoR knows.' : ''} Fill it in here.',
                    style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            if (!canComplete && !canEdit)
              const Text('Ask someone who may fill in customer details, or choose another sales type.', style: TextStyle(fontSize: 13))
            else ...[
              if (missing.contains('tin'))
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: TextField(
                    controller: _tin,
                    keyboardType: TextInputType.number,
                    maxLength: 14,
                    onChanged: (_) => setState(() {}),
                    decoration: InputDecoration(labelText: 'TIN (10 digits)', isDense: true, border: const OutlineInputBorder(), counterText: '', errorText: tinError),
                  ),
                ),
              if (missing.contains('region'))
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: regions.isNotEmpty
                      ? DropdownButtonFormField<String>(
                          initialValue: _region,
                          isExpanded: true,
                          decoration: const InputDecoration(labelText: 'Region', isDense: true, border: OutlineInputBorder()),
                          items: [for (final r in regions) DropdownMenuItem(value: r.name, child: Text(r.name))],
                          onChanged: (v) => setState(() => _region = v),
                        )
                      : TextField(
                          controller: _regionText,
                          maxLength: 100,
                          onChanged: (_) => setState(() {}),
                          decoration: const InputDecoration(labelText: 'Region', isDense: true, border: OutlineInputBorder(), counterText: ''),
                        ),
                ),
              if (missing.contains('city'))
                Padding(
                  padding: const EdgeInsets.only(bottom: 8),
                  child: TextField(
                    controller: _city,
                    maxLength: 100,
                    onChanged: (_) => setState(() {}),
                    decoration: const InputDecoration(labelText: 'City', hintText: 'Addis Ababa', isDense: true, border: OutlineInputBorder(), counterText: ''),
                  ),
                ),
              Align(
                alignment: Alignment.centerRight,
                child: FilledButton.icon(
                  onPressed: ready ? () => _save(missing, canEdit) : null,
                  icon: _saving ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.save_outlined),
                  label: Text('Save to ${c.name}'),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
