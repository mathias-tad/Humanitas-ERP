import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/sales_enhancement_models.dart';
import '../providers/sales_providers.dart';

const _taxTypeLabels = {
  'vat': 'VAT',
  'gst': 'GST',
  'sales_tax': 'Sales tax',
  'service_tax': 'Service tax',
  'excise': 'Excise',
  'customs': 'Customs',
  'withholding': 'Withholding',
  'other': 'Other',
};

class TaxRulesScreen extends ConsumerStatefulWidget {
  const TaxRulesScreen({super.key});

  @override
  ConsumerState<TaxRulesScreen> createState() => _TaxRulesScreenState();
}

class _TaxRulesScreenState extends ConsumerState<TaxRulesScreen> {
  List<TaxRuleRow> _rules = [];
  bool _loading = true;
  String _search = '';
  String? _typeFilter;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await ref.read(salesRepositoryProvider).listTaxRules(search: _search.isEmpty ? null : _search, taxType: _typeFilter);
      if (!mounted) return;
      setState(() { _rules = data; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _openForm([TaxRuleRow? existing]) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _TaxRuleForm(repo: ref.read(salesRepositoryProvider), existing: existing),
    );
    if (saved == true) _load();
  }

  Future<void> _delete(TaxRuleRow r) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Archive ${r.name}?'),
        content: const Text('The tax rule will be deactivated.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Archive')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await ref.read(salesRepositoryProvider).deleteTaxRule(r.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('"${r.name}" archived')));
      _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_tax_rules')) {
      return Scaffold(appBar: AppBar(title: const Text('Tax Rules')), body: const Center(child: Text('Access denied')));
    }
    return Scaffold(
      appBar: AppBar(
        title: const Text('Tax Rules'),
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(48),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
            child: TextField(
              decoration: const InputDecoration(hintText: 'Search by name or code', prefixIcon: Icon(Icons.search), isDense: true, border: OutlineInputBorder()),
              onChanged: (v) { _search = v; _load(); },
            ),
          ),
        ),
      ),
      floatingActionButton: auth.hasPermission('create_tax_rules')
          ? FloatingActionButton(onPressed: () => _openForm(), tooltip: 'New tax rule', child: const Icon(Icons.add))
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _rules.isEmpty
              ? const Center(child: Text('No tax rules found.'))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    itemCount: _rules.length,
                    itemBuilder: (_, i) {
                      final r = _rules[i];
                      return ListTile(
                        title: Text(r.name),
                        subtitle: Text('${r.code} · ${_taxTypeLabels[r.taxType] ?? r.taxType} · ${r.isGroup ? "Group" : "${r.rate}%"}'),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text(r.active ? 'Active' : 'Inactive', style: TextStyle(color: r.active ? Colors.green : Colors.grey, fontSize: 12)),
                            if (auth.hasPermission('delete_tax_rules'))
                              IconButton(icon: const Icon(Icons.archive_outlined, size: 20), tooltip: 'Archive ${r.name}', onPressed: () => _delete(r)),
                          ],
                        ),
                        onTap: auth.hasPermission('edit_tax_rules') ? () => _openForm(r) : null,
                      );
                    },
                  ),
                ),
    );
  }
}

class _TaxRuleForm extends StatefulWidget {
  final dynamic repo;
  final TaxRuleRow? existing;
  const _TaxRuleForm({required this.repo, this.existing});

  @override
  State<_TaxRuleForm> createState() => _TaxRuleFormState();
}

class _TaxRuleFormState extends State<_TaxRuleForm> {
  late final TextEditingController _name, _code, _rate, _country, _region, _seq;
  late String _taxType, _appliesTo;
  late bool _isCompound, _isGroup;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _name = TextEditingController(text: widget.existing?.name ?? '');
    _code = TextEditingController(text: widget.existing?.code ?? '');
    _rate = TextEditingController(text: widget.existing?.rate.toString() ?? '0');
    _country = TextEditingController(text: widget.existing?.countryCode ?? '');
    _region = TextEditingController(text: widget.existing?.region ?? '');
    _seq = TextEditingController(text: (widget.existing?.sequence ?? 10).toString());
    _taxType = widget.existing?.taxType ?? 'vat';
    _appliesTo = widget.existing?.appliesTo ?? 'sale';
    _isCompound = widget.existing?.isCompound ?? false;
    _isGroup = widget.existing?.isGroup ?? false;
  }

  @override
  void dispose() { _name.dispose(); _code.dispose(); _rate.dispose(); _country.dispose(); _region.dispose(); _seq.dispose(); super.dispose(); }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty || _code.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Name and code are required')));
      return;
    }
    setState(() => _saving = true);
    try {
      await widget.repo.saveTaxRule(id: widget.existing?.id, body: {
        'name': _name.text.trim(),
        'code': _code.text.trim(),
        'tax_type': _taxType,
        'rate': double.tryParse(_rate.text) ?? 0,
        'country_code': _country.text.trim().isEmpty ? null : _country.text.trim(),
        'region': _region.text.trim().isEmpty ? null : _region.text.trim(),
        'applies_to': _appliesTo,
        'is_compound': _isCompound,
        'is_group': _isGroup,
        'sequence': int.tryParse(_seq.text) ?? 10,
      });
      if (!mounted) return;
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom, left: 16, right: 16, top: 16),
      child: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(widget.existing != null ? 'Edit tax rule' : 'New tax rule', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            TextField(controller: _name, decoration: const InputDecoration(labelText: 'Name'), maxLength: 100),
            const SizedBox(height: 8),
            TextField(controller: _code, decoration: const InputDecoration(labelText: 'Code'), maxLength: 20),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: _taxType,
              decoration: const InputDecoration(labelText: 'Tax type'),
              items: _taxTypeLabels.entries.map((e) => DropdownMenuItem(value: e.key, child: Text(e.value))).toList(),
              onChanged: (v) { if (v != null) setState(() => _taxType = v); },
            ),
            const SizedBox(height: 8),
            TextField(controller: _rate, decoration: const InputDecoration(labelText: 'Rate (%)'), keyboardType: TextInputType.number),
            const SizedBox(height: 8),
            TextField(controller: _country, decoration: const InputDecoration(labelText: 'Country code', hintText: 'e.g. IN, US'), maxLength: 3),
            const SizedBox(height: 8),
            TextField(controller: _region, decoration: const InputDecoration(labelText: 'Region', hintText: 'e.g. Maharashtra'), maxLength: 50),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: _appliesTo,
              decoration: const InputDecoration(labelText: 'Applies to'),
              items: const [
                DropdownMenuItem(value: 'sale', child: Text('Sales only')),
                DropdownMenuItem(value: 'purchase', child: Text('Purchases only')),
                DropdownMenuItem(value: 'both', child: Text('Both')),
              ],
              onChanged: (v) { if (v != null) setState(() => _appliesTo = v); },
            ),
            const SizedBox(height: 8),
            TextField(controller: _seq, decoration: const InputDecoration(labelText: 'Sequence'), keyboardType: TextInputType.number),
            SwitchListTile(title: const Text('Compound (tax on tax)'), value: _isCompound, onChanged: (v) => setState(() => _isCompound = v)),
            SwitchListTile(title: const Text('Tax group'), value: _isGroup, onChanged: (v) => setState(() => _isGroup = v)),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: _saving ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : Text(widget.existing != null ? 'Save changes' : 'Create'),
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}
