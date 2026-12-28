import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../../core/widgets/dual_date_picker.dart';
import '../models/bom.dart';
import '../models/manufacturing_order.dart';
import '../providers/manufacturing_providers.dart';
import '../services/manufacturing_service.dart';

typedef PickedProduct = ({String id, String name, String? sku});

/// New manufacturing order: the product (searched, not typed as an id), its bill of
/// materials (the current one is chosen for you), the quantity, dates and priority.
/// Pops with the created order.
class NewManufacturingOrderScreen extends ConsumerStatefulWidget {
  const NewManufacturingOrderScreen({super.key});

  @override
  ConsumerState<NewManufacturingOrderScreen> createState() => _NewManufacturingOrderScreenState();
}

class _NewManufacturingOrderScreenState extends ConsumerState<NewManufacturingOrderScreen> {
  final _qty = TextEditingController(text: '1');
  final _origin = TextEditingController();
  final _notes = TextEditingController();
  PickedProduct? _product;
  List<Bom> _boms = const [];
  String? _bomId;
  bool _loadingBoms = false;
  DateTime? _planned = DateTime.now();
  DateTime? _deadline;
  String _priority = 'normal';
  ({String id, String name})? _src;
  ({String id, String name})? _dest;
  bool _saving = false;
  String? _error;

  @override
  void dispose() {
    _qty.dispose();
    _origin.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _pickProduct() async {
    final p = await showModalBottomSheet<PickedProduct>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const FractionallySizedBox(heightFactor: 0.85, child: MfgProductPicker()),
    );
    if (p == null || !mounted) return;
    setState(() {
      _product = p;
      _boms = const [];
      _bomId = null;
      _loadingBoms = true;
      _error = null;
    });
    try {
      final boms = await ref.read(manufacturingRepositoryProvider).listBomsForProduct(p.id);
      if (!mounted) return;
      final current = boms.where((b) => b.isActive).toList();
      setState(() {
        _boms = current;
        _bomId = current.isEmpty ? null : current.first.id;
      });
    } on ManufacturingApiException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loadingBoms = false);
    }
  }

  Future<void> _pickLocation(bool dest) async {
    final l = await showModalBottomSheet<({String id, String name})>(
      context: context,
      isScrollControlled: true,
      builder: (_) => const FractionallySizedBox(heightFactor: 0.75, child: MfgLocationPicker()),
    );
    if (l == null || !mounted) return;
    setState(() {
      if (dest) {
        _dest = l;
      } else {
        _src = l;
      }
    });
  }

  Widget _locationField(String label, ({String id, String name})? value, bool dest) {
    return InkWell(
      key: Key(dest ? 'mo-dest' : 'mo-src'),
      onTap: _saving ? null : () => _pickLocation(dest),
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          border: const OutlineInputBorder(),
          suffixIcon: value == null
              ? const Icon(Icons.place_outlined)
              : IconButton(
                  tooltip: 'Use the default',
                  icon: const Icon(Icons.clear),
                  onPressed: () => setState(() {
                    if (dest) {
                      _dest = null;
                    } else {
                      _src = null;
                    }
                  }),
                ),
        ),
        child: Text(value?.name ?? 'Default (Manufacturing Settings, else warehouse stock)'),
      ),
    );
  }

  Future<void> _pickDate(bool deadline) async {
    final now = DateTime.now();
    final d = await showAppDatePicker(
      context: context,
      initialDate: (deadline ? _deadline : _planned) ?? now,
      firstDate: DateTime(now.year - 1),
      lastDate: DateTime(now.year + 5),
    );
    if (d == null || !mounted) return;
    setState(() {
      if (deadline) {
        _deadline = d;
      } else {
        _planned = d;
      }
    });
  }

  /// The request body, in the shape POST /manufacturing/orders accepts.
  Map<String, dynamic> _body(double quantity) {
    String ymd(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
    return {
      'product_id': _product!.id,
      if (_bomId != null) 'bom_id': _bomId,
      'quantity': quantity,
      'priority': _priority,
      if (_planned != null) 'date_planned': ymd(_planned!),
      if (_deadline != null) 'date_deadline': ymd(_deadline!),
      if (_src != null) 'location_src_id': _src!.id,
      if (_dest != null) 'location_dest_id': _dest!.id,
      if (_origin.text.trim().isNotEmpty) 'origin': _origin.text.trim(),
      if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
    };
  }

  Future<void> _save() async {
    if (_product == null) {
      setState(() => _error = 'Choose the product to make');
      return;
    }
    final q = double.tryParse(_qty.text.replaceAll(',', '.'));
    if (q == null || q <= 0) {
      setState(() => _error = 'Enter the quantity to produce');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final created = await ref.read(manufacturingRepositoryProvider).createOrder(_body(q));
      if (!mounted) return;
      Navigator.of(context).pop(created);
    } on ManufacturingApiException catch (e) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = e.message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final fmt = DateFormat('d MMM y');
    return Scaffold(
      appBar: AppBar(title: const Text('New Manufacturing Order')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          InkWell(
            key: const Key('mo-product'),
            onTap: _saving ? null : _pickProduct,
            child: InputDecorator(
              decoration: const InputDecoration(
                labelText: 'Product',
                border: OutlineInputBorder(),
                suffixIcon: Icon(Icons.search),
              ),
              child: Text(
                _product == null
                    ? 'Choose the product to make'
                    : [_product!.name, ?_product!.sku].join(' · '),
                style: _product == null ? TextStyle(color: cs.onSurfaceVariant) : null,
              ),
            ),
          ),
          const SizedBox(height: 12),
          if (_product != null)
            _loadingBoms
                ? const LinearProgressIndicator()
                : DropdownButtonFormField<String?>(
                    key: const Key('mo-bom'),
                    initialValue: _bomId,
                    decoration: const InputDecoration(labelText: 'Bill of materials', border: OutlineInputBorder()),
                    items: [
                      DropdownMenuItem<String?>(
                        value: null,
                        child: Text(_boms.isEmpty ? 'No bill of materials for this product' : 'None'),
                      ),
                      for (final b in _boms)
                        DropdownMenuItem<String?>(value: b.id, child: Text(b.reference)),
                    ],
                    onChanged: (v) => setState(() => _bomId = v),
                  ),
          if (_product != null) const SizedBox(height: 12),
          TextField(
            key: const Key('mo-qty'),
            controller: _qty,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            decoration: const InputDecoration(labelText: 'Quantity to produce', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _pickDate(false),
                  icon: const Icon(Icons.event_outlined),
                  label: Text(_planned == null ? 'Scheduled date' : 'Scheduled ${fmt.format(_planned!)}'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _pickDate(true),
                  icon: const Icon(Icons.flag_outlined),
                  label: Text(_deadline == null ? 'Deadline' : 'Due ${fmt.format(_deadline!)}'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: _priority,
            decoration: const InputDecoration(labelText: 'Priority', border: OutlineInputBorder()),
            items: [
              for (final e in moPriorities.entries) DropdownMenuItem(value: e.key, child: Text(e.value)),
            ],
            onChanged: (v) => setState(() => _priority = v ?? 'normal'),
          ),
          const SizedBox(height: 12),
          _locationField('Components location', _src, false),
          const SizedBox(height: 12),
          _locationField('Finished products location', _dest, true),
          const SizedBox(height: 12),
          TextField(
            controller: _origin,
            decoration: const InputDecoration(labelText: 'Source document (optional)', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _notes,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Notes (optional)', border: OutlineInputBorder()),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 12),
              child: Text(_error!, style: TextStyle(color: cs.error)),
            ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _saving ? null : _save,
            child: Text(_saving ? 'Creating...' : 'Create'),
          ),
        ],
      ),
    );
  }
}

/// Product search sheet; pops with the chosen product.
class MfgProductPicker extends ConsumerStatefulWidget {
  const MfgProductPicker({super.key});

  @override
  ConsumerState<MfgProductPicker> createState() => _MfgProductPickerState();
}

class _MfgProductPickerState extends ConsumerState<MfgProductPicker> {
  Timer? _debounce;
  Future<List<PickedProduct>>? _results;

  @override
  void initState() {
    super.initState();
    _results = ref.read(manufacturingRepositoryProvider).searchProducts('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: TextField(
            autofocus: true,
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Product name, SKU or barcode',
              border: OutlineInputBorder(),
              isDense: true,
            ),
            onChanged: (text) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), () {
                if (mounted) setState(() => _results = ref.read(manufacturingRepositoryProvider).searchProducts(text));
              });
            },
          ),
        ),
        Expanded(
          child: FutureBuilder<List<PickedProduct>>(
            future: _results,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Center(
                  child: Text(snap.error.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
                );
              }
              final items = snap.data ?? const [];
              if (items.isEmpty) return const Center(child: Text('No product found'));
              return ListView.builder(
                itemCount: items.length,
                itemBuilder: (context, i) {
                  final p = items[i];
                  return ListTile(
                    title: Text(p.name),
                    subtitle: p.sku == null ? null : Text(p.sku!),
                    onTap: () => Navigator.pop(context, p),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}

/// Stock location search sheet; pops with the chosen location.
class MfgLocationPicker extends ConsumerStatefulWidget {
  const MfgLocationPicker({super.key});

  @override
  ConsumerState<MfgLocationPicker> createState() => _MfgLocationPickerState();
}

class _MfgLocationPickerState extends ConsumerState<MfgLocationPicker> {
  Timer? _debounce;
  Future<List<({String id, String name})>>? _results;

  @override
  void initState() {
    super.initState();
    _results = ref.read(manufacturingRepositoryProvider).searchLocations('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 8),
          child: TextField(
            autofocus: true,
            decoration: const InputDecoration(
              prefixIcon: Icon(Icons.search),
              hintText: 'Location code or name',
              border: OutlineInputBorder(),
              isDense: true,
            ),
            onChanged: (text) {
              _debounce?.cancel();
              _debounce = Timer(const Duration(milliseconds: 300), () {
                if (mounted) setState(() => _results = ref.read(manufacturingRepositoryProvider).searchLocations(text));
              });
            },
          ),
        ),
        Expanded(
          child: FutureBuilder<List<({String id, String name})>>(
            future: _results,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Center(
                  child: Text(snap.error.toString(), style: TextStyle(color: Theme.of(context).colorScheme.error)),
                );
              }
              final items = snap.data ?? const [];
              if (items.isEmpty) return const Center(child: Text('No location found'));
              return ListView.builder(
                itemCount: items.length,
                itemBuilder: (context, i) {
                  final l = items[i];
                  return ListTile(
                    leading: const Icon(Icons.place_outlined),
                    title: Text(l.name),
                    onTap: () => Navigator.pop(context, l),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}
