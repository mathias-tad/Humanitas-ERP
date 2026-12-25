import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/providers/providers.dart';

/// A document's public link (opens the printed invoice / receipt without signing in).
class DocumentLinkInfo {
  final String id;
  final String? url;
  final int views;
  final DateTime? expiresAt;

  const DocumentLinkInfo({required this.id, this.url, this.views = 0, this.expiresAt});

  factory DocumentLinkInfo.fromJson(Map<String, dynamic> j) => DocumentLinkInfo(
        id: '${j['id']}',
        url: j['url'] as String?,
        views: (j['views'] as num?)?.toInt() ?? 0,
        expiresAt: j['expires_at'] != null ? DateTime.tryParse('${j['expires_at']}') : null,
      );
}

/// What the Send to customer sheet shows: the links, and where the customer is reached.
class SharingInfo {
  final List<DocumentLinkInfo> links;
  final String? email;
  final String? phone;
  final int messagesSent;

  const SharingInfo({required this.links, this.email, this.phone, this.messagesSent = 0});

  DocumentLinkInfo? get activeLink {
    for (final l in links) {
      if (l.url != null) return l;
    }
    return null;
  }

  factory SharingInfo.fromJson(Map<String, dynamic> j) {
    final r = (j['recipients'] as Map?)?.cast<String, dynamic>() ?? const {};
    return SharingInfo(
      links: ((j['links'] as List?) ?? const []).map((e) => DocumentLinkInfo.fromJson((e as Map).cast<String, dynamic>())).toList(),
      email: r['email'] as String?,
      phone: r['phone'] as String?,
      messagesSent: ((j['messages'] as List?) ?? const []).length,
    );
  }
}

/// One line per channel from the server's answer: "Email sent to …", "SMS not sent: …".
List<String> sendResultLines(Map<String, dynamic> body) {
  final results = (body['results'] as List?) ?? const [];
  return results.map((e) {
    final r = (e as Map).cast<String, dynamic>();
    final what = r['channel'] == 'sms' ? 'SMS' : 'Email';
    return r['status'] == 'sent' ? '$what sent to ${r['recipient']}' : '$what not sent: ${r['error'] ?? r['status']}';
  }).toList();
}

String _base(String kind) => kind == 'payment' ? '/invoicing/payments' : '/invoicing/invoices';

/// Send an invoice, note or receipt to the customer by email and/or SMS with its link, or copy the link.
class SendToCustomerSheet extends ConsumerStatefulWidget {
  final String kind; // invoice | payment
  final String id;
  final String label;

  const SendToCustomerSheet({super.key, required this.kind, required this.id, required this.label});

  static Future<void> open(BuildContext context, {required String kind, required String id, required String label}) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (_) => SendToCustomerSheet(kind: kind, id: id, label: label),
    );
  }

  @override
  ConsumerState<SendToCustomerSheet> createState() => _SendToCustomerSheetState();
}

class _SendToCustomerSheetState extends ConsumerState<SendToCustomerSheet> {
  SharingInfo? _info;
  String? _error;
  bool _busy = false;
  bool _byEmail = true;
  bool _bySms = true;
  final _email = TextEditingController();
  final _phone = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _email.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final res = await ref.read(apiClientProvider).dio.get('${_base(widget.kind)}/${widget.id}/sharing');
      final info = SharingInfo.fromJson((res.data as Map).cast<String, dynamic>());
      if (!mounted) return;
      setState(() {
        _info = info;
        _email.text = info.email ?? '';
        _phone.text = info.phone ?? '';
        _byEmail = info.email != null;
        _bySms = info.phone != null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    }
  }

  void _toast(String text, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? Theme.of(context).colorScheme.error : null));
  }

  Future<void> _makeLink() async {
    setState(() => _busy = true);
    try {
      final res = await ref.read(apiClientProvider).dio.post('${_base(widget.kind)}/${widget.id}/link', data: {});
      final url = (res.data as Map)['url'] as String?;
      if (url != null) await Clipboard.setData(ClipboardData(text: url));
      await _load();
      if (mounted) _toast('Link copied');
    } catch (e) {
      if (mounted) _toast(e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() async {
    setState(() => _busy = true);
    try {
      final res = await ref.read(apiClientProvider).dio.post('${_base(widget.kind)}/${widget.id}/send-to-customer', data: {
        'email': _byEmail,
        'sms': _bySms,
        if (_byEmail && _email.text.trim().isNotEmpty) 'to_email': _email.text.trim(),
        if (_bySms && _phone.text.trim().isNotEmpty) 'to_phone': _phone.text.trim(),
      });
      final lines = sendResultLines((res.data as Map).cast<String, dynamic>());
      if (!mounted) return;
      _toast(lines.join('\n'), error: lines.any((l) => l.contains('not sent')));
      if (!lines.any((l) => l.contains('not sent'))) Navigator.of(context).pop();
    } catch (e) {
      if (mounted) _toast(e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final info = _info;
    final link = info?.activeLink;
    return Padding(
      padding: EdgeInsets.fromLTRB(16, 16, 16, MediaQuery.of(context).viewInsets.bottom + 16),
      child: SingleChildScrollView(
        child: Column(
          key: const Key('send-to-customer-sheet'),
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Send ${widget.label} to the customer', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text('The customer gets a link to view and print it without signing in.', style: TextStyle(color: Theme.of(context).hintColor, fontSize: 13)),
            const SizedBox(height: 12),
            if (_error != null) Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
            if (info == null && _error == null) const Center(child: Padding(padding: EdgeInsets.all(16), child: CircularProgressIndicator())),
            if (info != null) ...[
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _byEmail,
                onChanged: (v) => setState(() => _byEmail = v ?? false),
                title: const Text('By email'),
              ),
              TextField(controller: _email, enabled: _byEmail, keyboardType: TextInputType.emailAddress, decoration: const InputDecoration(labelText: 'Email address')),
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _bySms,
                onChanged: (v) => setState(() => _bySms = v ?? false),
                title: const Text('By SMS'),
              ),
              TextField(controller: _phone, enabled: _bySms, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Mobile number', hintText: '0911 234 567')),
              const SizedBox(height: 12),
              if (link?.url != null)
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.link),
                  title: Text(link!.url!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12)),
                  subtitle: Text('Opened ${link.views} time${link.views == 1 ? '' : 's'}'),
                  trailing: IconButton(
                    tooltip: 'Copy link',
                    icon: const Icon(Icons.copy),
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: link.url!));
                      if (mounted) _toast('Link copied');
                    },
                  ),
                )
              else
                OutlinedButton.icon(onPressed: _busy ? null : _makeLink, icon: const Icon(Icons.link), label: const Text('Make link')),
              const SizedBox(height: 12),
              FilledButton.icon(
                key: const Key('send-to-customer-send'),
                onPressed: _busy || (!_byEmail && !_bySms) ? null : _send,
                icon: _busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.send),
                label: const Text('Send'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
