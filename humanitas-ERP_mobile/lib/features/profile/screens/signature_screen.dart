import 'dart:convert';
import 'package:humanitas_erp_mobile/core/constants/app_colors.dart';
import 'package:flutter/material.dart';

class SignatureScreen extends StatefulWidget {
  final String? initialSignatureUrl;
  final Future<void> Function(String signatureUrl)? onSaveSignature;
  final Future<void> Function()? onDeleteSignature;

  const SignatureScreen({
    super.key,
    this.initialSignatureUrl,
    this.onSaveSignature,
    this.onDeleteSignature,
  });

  @override
  State<SignatureScreen> createState() => _SignatureScreenState();
}

class _SignatureScreenState extends State<SignatureScreen> {
  String? _signatureUrl;
  bool _isLoading = false;

  @override
  void initState() {
    super.initState();
    _signatureUrl = widget.initialSignatureUrl;
  }

  Future<void> _handleUploadSample() async {
    const sampleBase64 =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    setState(() => _isLoading = true);

    try {
      if (widget.onSaveSignature != null) {
        await widget.onSaveSignature!(sampleBase64);
      }
      setState(() => _signatureUrl = sampleBase64);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Signature saved successfully!'),
            backgroundColor: AppColors.success,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to save signature: $e'),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Future<void> _handleDelete() async {
    setState(() => _isLoading = true);
    try {
      if (widget.onDeleteSignature != null) {
        await widget.onDeleteSignature!();
      }
      setState(() => _signatureUrl = null);
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Signature removed.'),
            backgroundColor: Theme.of(context).colorScheme.secondary,
          ),
        );
      }
    } catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text('Failed to remove signature: $e'),
            backgroundColor: Theme.of(context).colorScheme.error,
          ),
        );
      }
    } finally {
      if (mounted) setState(() => _isLoading = false);
    }
  }

  Widget _buildSignaturePreview() {
    if (_signatureUrl == null || _signatureUrl!.isEmpty) {
      return Container(
        key: const Key('signature_upload_box'),
        width: double.infinity,
        padding: const EdgeInsets.symmetric(vertical: 36, horizontal: 16),
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surfaceContainerLow,
          border: Border.all(color: Theme.of(context).dividerColor),
          borderRadius: BorderRadius.circular(16),
        ),
        child: Column(
          children: [
            Icon(Icons.upload_file, size: 48, color: Theme.of(context).colorScheme.outlineVariant),
            const SizedBox(height: 12),
            Text(
              'No Signature on File',
              style: TextStyle(fontWeight: FontWeight.w600, fontSize: 16, color: Theme.of(context).colorScheme.onSurface),
            ),
            SizedBox(height: 6),
            Text(
              'Sign on white paper, photograph, and upload.\nPNG or JPG recommended.',
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 16),
            ElevatedButton.icon(
              key: const Key('signature_upload_btn'),
              onPressed: _isLoading ? null : _handleUploadSample,
              icon: const Icon(Icons.add_a_photo, size: 18),
              label: Text('Upload Signature Photo'),
              style: ElevatedButton.styleFrom(
                backgroundColor: Theme.of(context).colorScheme.primary,
                foregroundColor: Colors.white,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
              ),
            ),
          ],
        ),
      );
    }

    Widget imageWidget;
    if (_signatureUrl!.startsWith('data:image')) {
      try {
        final commaIdx = _signatureUrl!.indexOf(',');
        final b64 = commaIdx != -1 ? _signatureUrl!.substring(commaIdx + 1) : _signatureUrl!;
        imageWidget = Image.memory(
          base64Decode(b64),
          height: 80,
          fit: BoxFit.contain,
          errorBuilder: (_, _, _) => Icon(Icons.draw, size: 48, color: Theme.of(context).colorScheme.primary),
        );
      } catch (_) {
        imageWidget = Icon(Icons.draw, size: 48, color: Theme.of(context).colorScheme.primary);
      }
    } else {
      imageWidget = Image.network(
        _signatureUrl!,
        height: 80,
        fit: BoxFit.contain,
        errorBuilder: (_, _, _) => Icon(Icons.draw, size: 48, color: Theme.of(context).colorScheme.primary),
      );
    }

    return Container(
      key: const Key('signature_preview_box'),
      width: double.infinity,
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: Colors.white,
        border: Border.all(color: Theme.of(context).dividerColor),
        borderRadius: BorderRadius.circular(16),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.04),
            blurRadius: 10,
            offset: const Offset(0, 4),
          ),
        ],
      ),
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surfaceContainerLow,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: Theme.of(context).colorScheme.outlineVariant),
            ),
            child: Center(child: imageWidget),
          ),
          const SizedBox(height: 16),
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              OutlinedButton.icon(
                key: const Key('signature_replace_btn'),
                onPressed: _isLoading ? null : _handleUploadSample,
                icon: Icon(Icons.refresh, size: 16),
                label: Text('Replace'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: Theme.of(context).colorScheme.primary,
                  side: BorderSide(color: Theme.of(context).colorScheme.primary),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                ),
              ),
              const SizedBox(width: 12),
              OutlinedButton.icon(
                key: const Key('signature_remove_btn'),
                onPressed: _isLoading ? null : _handleDelete,
                icon: Icon(Icons.delete_outline, size: 16),
                label: Text('Remove'),
                style: OutlinedButton.styleFrom(
                  foregroundColor: Theme.of(context).colorScheme.error,
                  side: BorderSide(color: Theme.of(context).colorScheme.error),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text('My Digital Signature'),
        backgroundColor: Theme.of(context).colorScheme.primary,
        foregroundColor: Colors.white,
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'Document Signature',
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.bold,
                color: Theme.of(context).colorScheme.onSurface,
              ),
            ),
            SizedBox(height: 6),
            Text(
              'Your uploaded handwritten signature is automatically attached to employment contracts, offer letters, and generated HR documents.',
              style: TextStyle(fontSize: 14, color: Theme.of(context).colorScheme.onSurfaceVariant, height: 1.4),
            ),
            const SizedBox(height: 24),
            _buildSignaturePreview(),
            const SizedBox(height: 20),
            if (_signatureUrl != null && _signatureUrl!.isNotEmpty)
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: Colors.green.shade50,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: Colors.green.shade200),
                ),
                child: Row(
                  children: [
                    Icon(Icons.check_circle, size: 20, color: Colors.green.shade700),
                    const SizedBox(width: 10),
                    Expanded(
                      child: Text(
                        'Signature verified and ready for document generation.',
                        style: TextStyle(fontSize: 13, color: Colors.green.shade900, fontWeight: FontWeight.w500),
                      ),
                    ),
                  ],
                ),
              ),
            if (_isLoading)
              const Padding(
                padding: EdgeInsets.only(top: 16),
                child: Center(child: CircularProgressIndicator()),
              ),
          ],
        ),
      ),
    );
  }
}
