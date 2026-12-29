import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/sales_enhancement_models.dart';
import '../providers/sales_providers.dart';

class CarriersScreen extends ConsumerStatefulWidget {
  const CarriersScreen({super.key});

  @override
  ConsumerState<CarriersScreen> createState() => _CarriersScreenState();
}

class _CarriersScreenState extends ConsumerState<CarriersScreen> {
  List<CarrierRow> _carriers = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await ref.read(salesRepositoryProvider).listCarriers();
      if (!mounted) return;
      setState(() { _carriers = data; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _openForm([CarrierRow? existing]) async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _CarrierForm(
        repo: ref.read(salesRepositoryProvider),
        existing: existing,
      ),
    );
    if (saved == true) _load();
  }

  Future<void> _delete(CarrierRow c) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete ${c.name}?'),
        content: const Text('Existing deliveries keep their tracking numbers.'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Keep')),
          TextButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Delete')),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await ref.read(salesRepositoryProvider).deleteCarrier(c.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('"${c.name}" deleted')));
      _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_sales_carriers')) {
      return Scaffold(appBar: AppBar(title: const Text('Carriers')), body: const Center(child: Text('Access denied')));
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Carriers')),
      floatingActionButton: auth.hasPermission('create_sales_carriers')
          ? FloatingActionButton(onPressed: () => _openForm(), tooltip: 'New carrier', child: const Icon(Icons.add))
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _carriers.isEmpty
              ? const Center(child: Text('No carriers configured yet.'))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    itemCount: _carriers.length,
                    itemBuilder: (_, i) {
                      final c = _carriers[i];
                      return ListTile(
                        title: Text(c.name),
                        subtitle: Text('${c.code} · ${c.carrierType}'),
                        trailing: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            if (c.isDefault) const Icon(Icons.star, color: Colors.amber, size: 18),
                            const SizedBox(width: 4),
                            Text(c.active ? 'Active' : 'Inactive', style: TextStyle(color: c.active ? Colors.green : Colors.grey, fontSize: 12)),
                            if (auth.hasPermission('delete_sales_carriers'))
                              IconButton(icon: const Icon(Icons.delete_outline, size: 20), tooltip: 'Delete ${c.name}', onPressed: () => _delete(c)),
                          ],
                        ),
                        onTap: auth.hasPermission('edit_sales_carriers') ? () => _openForm(c) : null,
                      );
                    },
                  ),
                ),
    );
  }
}

class _CarrierForm extends StatefulWidget {
  final dynamic repo;
  final CarrierRow? existing;
  const _CarrierForm({required this.repo, this.existing});

  @override
  State<_CarrierForm> createState() => _CarrierFormState();
}

class _CarrierFormState extends State<_CarrierForm> {
  late final TextEditingController _name;
  late final TextEditingController _code;
  late final TextEditingController _tracking;
  late String _type;
  late bool _isDefault;
  late bool _active;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _name = TextEditingController(text: widget.existing?.name ?? '');
    _code = TextEditingController(text: widget.existing?.code ?? '');
    _tracking = TextEditingController(text: widget.existing?.trackingUrlTemplate ?? '');
    _type = widget.existing?.carrierType ?? 'local_courier';
    _isDefault = widget.existing?.isDefault ?? false;
    _active = widget.existing?.active ?? true;
  }

  @override
  void dispose() { _name.dispose(); _code.dispose(); _tracking.dispose(); super.dispose(); }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty || _code.text.trim().isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('Name and code are required')));
      return;
    }
    setState(() => _saving = true);
    try {
      await widget.repo.saveCarrier(
        id: widget.existing?.id,
        body: {
          'name': _name.text.trim(),
          'code': _code.text.trim(),
          'carrier_type': _type,
          'tracking_url_template': _tracking.text.trim().isEmpty ? null : _tracking.text.trim(),
          'is_default': _isDefault,
          'active': _active,
        },
      );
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
            Text(widget.existing != null ? 'Edit carrier' : 'New carrier', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            TextField(controller: _name, decoration: const InputDecoration(labelText: 'Name'), maxLength: 100),
            const SizedBox(height: 8),
            TextField(controller: _code, decoration: const InputDecoration(labelText: 'Code'), maxLength: 20),
            const SizedBox(height: 8),
            DropdownButtonFormField<String>(
              initialValue: _type,
              decoration: const InputDecoration(labelText: 'Carrier type'),
              items: const [
                DropdownMenuItem(value: 'local_courier', child: Text('Local courier')),
                DropdownMenuItem(value: 'manual', child: Text('Manual')),
              ],
              onChanged: (v) { if (v != null) setState(() => _type = v); },
            ),
            const SizedBox(height: 8),
            TextField(controller: _tracking, decoration: const InputDecoration(labelText: 'Tracking URL template', hintText: 'https://track.example.com/{tracking_number}')),
            const SizedBox(height: 8),
            SwitchListTile(title: const Text('Default carrier'), value: _isDefault, onChanged: (v) => setState(() => _isDefault = v)),
            SwitchListTile(title: const Text('Active'), value: _active, onChanged: (v) => setState(() => _active = v)),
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
