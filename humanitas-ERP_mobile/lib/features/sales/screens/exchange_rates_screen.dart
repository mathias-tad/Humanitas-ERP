import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/auth_provider.dart';
import '../models/sales_enhancement_models.dart';
import '../providers/sales_providers.dart';

class ExchangeRatesScreen extends ConsumerStatefulWidget {
  const ExchangeRatesScreen({super.key});

  @override
  ConsumerState<ExchangeRatesScreen> createState() => _ExchangeRatesScreenState();
}

class _ExchangeRatesScreenState extends ConsumerState<ExchangeRatesScreen> {
  List<ExchangeRateRow> _rates = [];
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final data = await ref.read(salesRepositoryProvider).listExchangeRates();
      if (!mounted) return;
      setState(() { _rates = data; _loading = false; });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loading = false);
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text('$e')));
    }
  }

  Future<void> _openForm() async {
    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      builder: (_) => _ExchangeRateForm(repo: ref.read(salesRepositoryProvider)),
    );
    if (saved == true) _load();
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    if (!auth.isModuleSubscribed('sales') || !auth.hasPermission('view_exchange_rates')) {
      return Scaffold(appBar: AppBar(title: const Text('Exchange Rates')), body: const Center(child: Text('Access denied')));
    }
    return Scaffold(
      appBar: AppBar(title: const Text('Exchange Rates')),
      floatingActionButton: auth.hasPermission('create_exchange_rates')
          ? FloatingActionButton(onPressed: _openForm, tooltip: 'Set rate', child: const Icon(Icons.add))
          : null,
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _rates.isEmpty
              ? const Center(child: Text('No exchange rates set.'))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    itemCount: _rates.length,
                    itemBuilder: (_, i) {
                      final r = _rates[i];
                      return ListTile(
                        title: Text('${r.fromCurrency} → ${r.toCurrency}'),
                        subtitle: Text('Date: ${r.rateDate} · Source: ${r.source ?? "manual"}'),
                        trailing: Text(r.rate.toString(), style: const TextStyle(fontWeight: FontWeight.w600, fontFeatures: [FontFeature.tabularFigures()])),
                      );
                    },
                  ),
                ),
    );
  }
}

class _ExchangeRateForm extends StatefulWidget {
  final dynamic repo;
  const _ExchangeRateForm({required this.repo});

  @override
  State<_ExchangeRateForm> createState() => _ExchangeRateFormState();
}

class _ExchangeRateFormState extends State<_ExchangeRateForm> {
  final _from = TextEditingController();
  final _to = TextEditingController();
  final _rate = TextEditingController();
  late final TextEditingController _date;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _date = TextEditingController(text: DateTime.now().toIso8601String().substring(0, 10));
  }

  @override
  void dispose() { _from.dispose(); _to.dispose(); _rate.dispose(); _date.dispose(); super.dispose(); }

  Future<void> _save() async {
    if (_from.text.trim().isEmpty || _to.text.trim().isEmpty || _rate.text.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(const SnackBar(content: Text('All fields are required')));
      return;
    }
    setState(() => _saving = true);
    try {
      await widget.repo.setExchangeRate({
        'from_currency': _from.text.trim().toUpperCase(),
        'to_currency': _to.text.trim().toUpperCase(),
        'rate': double.tryParse(_rate.text) ?? 0,
        'rate_date': _date.text.trim(),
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
            Text('Set exchange rate', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 12),
            TextField(controller: _from, decoration: const InputDecoration(labelText: 'From currency', hintText: 'e.g. USD'), maxLength: 3),
            const SizedBox(height: 8),
            TextField(controller: _to, decoration: const InputDecoration(labelText: 'To currency', hintText: 'e.g. ETB'), maxLength: 3),
            const SizedBox(height: 8),
            TextField(controller: _rate, decoration: const InputDecoration(labelText: 'Rate'), keyboardType: const TextInputType.numberWithOptions(decimal: true)),
            const SizedBox(height: 8),
            TextField(controller: _date, decoration: const InputDecoration(labelText: 'Rate date', hintText: 'YYYY-MM-DD')),
            const SizedBox(height: 4),
            Text('If a rate already exists for this pair and date it will be updated.', style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _saving ? null : _save,
              child: _saving ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Text('Save'),
            ),
            const SizedBox(height: 16),
          ],
        ),
      ),
    );
  }
}
