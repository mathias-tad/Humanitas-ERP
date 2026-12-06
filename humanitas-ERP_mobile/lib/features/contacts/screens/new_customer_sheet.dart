import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/constants/app_colors.dart';
import '../models/contact_models.dart';
import '../providers/contacts_providers.dart';
import '../repositories/contacts_repository.dart';

/// A customer created without leaving the quotation, invoice or POS ticket (create_customers_while_selling):
/// the name and the buyer details MoR prints. Returns the new contact with Navigator.pop.
class NewCustomerSheet extends ConsumerStatefulWidget {
  final String initialName;

  const NewCustomerSheet({super.key, this.initialName = ''});

  @override
  ConsumerState<NewCustomerSheet> createState() => _NewCustomerSheetState();
}

class _NewCustomerSheetState extends ConsumerState<NewCustomerSheet> {
  final _form = GlobalKey<FormState>();
  String _type = 'company';
  bool _saving = false;
  bool _sameTin = false;
  static const _fields = <(String, String, TextInputType?)>[
    ('legal_name', 'Legal name (as registered)', null),
    ('tin', 'TIN (10 digits)', TextInputType.number),
    ('vat_number', 'VAT registration number', null),
    ('phone', 'Phone', TextInputType.phone),
    ('email', 'Email', TextInputType.emailAddress),
    ('region', 'Region', null),
    ('city', 'City', null),
    ('subcity', 'Sub-city', null),
    ('woreda', 'Woreda', null),
    ('kebele', 'Kebele', null),
    ('house_number', 'House number', null),
  ];
  late final _name = TextEditingController(text: widget.initialName);
  late final Map<String, TextEditingController> _c = {for (final f in _fields) f.$1: TextEditingController()};

  @override
  void dispose() {
    _name.dispose();
    for (final c in _c.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save({bool allowDuplicate = false}) async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    final body = <String, dynamic>{
      'name': _name.text.trim(),
      'contact_type': _type,
      for (final f in _fields)
        if (_c[f.$1]!.text.trim().isNotEmpty && (f.$1 != 'legal_name' || _type == 'company')) f.$1: _c[f.$1]!.text.trim(),
      if (allowDuplicate) 'allow_duplicate': true,
    };
    try {
      final saved = await ref.read(contactsRepositoryProvider).createCustomer(body);
      invalidateContacts(ref);
      if (mounted) Navigator.pop(context, saved);
    } on ContactsApiException catch (e) {
      if (!mounted) return;
      setState(() {
        _saving = false;
        _sameTin = e.isConflict || e.message.contains('already has TIN');
      });
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(e.message), backgroundColor: AppColors.error));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
      child: Form(
        key: _form,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Row(
              children: [
                const Expanded(child: Text('New customer', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600))),
                IconButton(tooltip: 'Close', icon: const Icon(Icons.close), onPressed: () => Navigator.pop(context)),
              ],
            ),
            SegmentedButton<String>(
              segments: const [
                ButtonSegment(value: 'company', label: Text('Company'), icon: Icon(Icons.business_outlined)),
                ButtonSegment(value: 'person', label: Text('Person'), icon: Icon(Icons.person_outline)),
              ],
              selected: {_type},
              onSelectionChanged: (s) => setState(() => _type = s.first),
            ),
            const SizedBox(height: 12),
            TextFormField(
              controller: _name,
              autofocus: widget.initialName.isEmpty,
              maxLength: 255,
              decoration: InputDecoration(labelText: _type == 'company' ? 'Company name' : 'Full name', border: const OutlineInputBorder(), counterText: ''),
              validator: (v) => (v ?? '').trim().isEmpty ? 'Enter a name' : null,
            ),
            const SizedBox(height: 10),
            for (final f in _fields)
              if (f.$1 != 'legal_name' || _type == 'company')
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: TextFormField(
                    controller: _c[f.$1],
                    keyboardType: f.$3,
                    maxLength: f.$1 == 'tin' ? 14 : 100,
                    decoration: InputDecoration(
                      labelText: f.$2,
                      hintText: f.$1 == 'region' ? ethiopianRegions.take(3).join(', ') : null,
                      border: const OutlineInputBorder(),
                      counterText: '',
                      isDense: true,
                    ),
                    validator: f.$1 == 'tin' ? (v) => tinProblem(v ?? '') : null,
                  ),
                ),
            const Text('B2B, B2G and G2B sales need the TIN, region and city; exports need the TIN and city.',
                style: TextStyle(fontSize: 12, color: AppColors.textSecondaryLight)),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                if (_sameTin) TextButton(onPressed: _saving ? null : () => _save(allowDuplicate: true), child: const Text('Save anyway')),
                FilledButton(
                  onPressed: _saving ? null : _save,
                  child: _saving ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Create customer'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
