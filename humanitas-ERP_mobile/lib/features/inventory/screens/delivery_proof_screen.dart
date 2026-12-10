import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';

import '../../../core/constants/app_colors.dart';
import '../providers/operations_providers.dart';

/// Proof of delivery (featureslist §4): at the customer, the driver writes who received the goods,
/// lets them sign on the screen and takes up to three photos. Returns true when it was saved.
class DeliveryProofScreen extends ConsumerStatefulWidget {
  final String transferId;
  final String transferName;
  const DeliveryProofScreen({super.key, required this.transferId, required this.transferName});

  @override
  ConsumerState<DeliveryProofScreen> createState() => _DeliveryProofScreenState();
}

/// Up to three photos with each proof (the server refuses more).
const int maxProofPhotos = 3;

/// The strokes of a signature; an empty list of strokes is no signature.
class SignatureStrokes {
  final List<List<Offset>> strokes = [];

  bool get isEmpty => strokes.every((s) => s.isEmpty);

  void start(Offset p) => strokes.add([p]);
  void extend(Offset p) {
    if (strokes.isEmpty) strokes.add([]);
    strokes.last.add(p);
  }

  void clear() => strokes.clear();

  /// A signature needs some ink: more than a tap or two.
  bool get looksSigned => strokes.fold<int>(0, (n, s) => n + s.length) >= 8;
}

class SignaturePainter extends CustomPainter {
  final SignatureStrokes signature;
  final int version;
  SignaturePainter(this.signature, this.version);

  static final Paint ink = Paint()
    ..color = Colors.black
    ..strokeWidth = 3
    ..strokeCap = StrokeCap.round
    ..strokeJoin = StrokeJoin.round
    ..style = PaintingStyle.stroke;

  static void paintStrokes(Canvas canvas, SignatureStrokes signature) {
    for (final s in signature.strokes) {
      if (s.length == 1) {
        canvas.drawCircle(s.first, 1.5, Paint()..color = Colors.black);
        continue;
      }
      final path = Path()..moveTo(s.first.dx, s.first.dy);
      for (final p in s.skip(1)) {
        path.lineTo(p.dx, p.dy);
      }
      canvas.drawPath(path, ink);
    }
  }

  @override
  void paint(Canvas canvas, Size size) => paintStrokes(canvas, signature);

  @override
  bool shouldRepaint(SignaturePainter old) => old.version != version;
}

/// The signature as a PNG on white, the size it was drawn at.
Future<List<int>> signaturePng(SignatureStrokes signature, Size size) async {
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder, Offset.zero & size);
  canvas.drawRect(Offset.zero & size, Paint()..color = Colors.white);
  SignaturePainter.paintStrokes(canvas, signature);
  final image = await recorder.endRecording().toImage(size.width.ceil(), size.height.ceil());
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  return data!.buffer.asUint8List();
}

class _DeliveryProofScreenState extends ConsumerState<DeliveryProofScreen> {
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _notes = TextEditingController();
  final _signature = SignatureStrokes();
  final List<XFile> _photos = [];
  int _version = 0;
  Size _padSize = const Size(320, 180);
  bool _saving = false;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _notes.dispose();
    super.dispose();
  }

  void _snack(String message, {bool error = false}) {
    ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message), backgroundColor: error ? AppColors.error : null));
  }

  Future<void> _takePhoto() async {
    if (_photos.length >= maxProofPhotos) return;
    try {
      final photo = await ImagePicker().pickImage(source: ImageSource.camera, maxWidth: 1600, imageQuality: 80);
      if (photo != null && mounted) setState(() => _photos.add(photo));
    } catch (e) {
      if (mounted) _snack('Could not open the camera: $e', error: true);
    }
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.isEmpty) {
      _snack('Write the name of the person who received the goods', error: true);
      return;
    }
    if (!_signature.looksSigned) {
      _snack('Let the recipient sign in the box', error: true);
      return;
    }
    setState(() => _saving = true);
    final repo = ref.read(operationsRepositoryProvider);
    try {
      final png = await signaturePng(_signature, _padSize);
      await repo.saveProof(widget.transferId, recipientName: name, recipientPhone: _phone.text, notes: _notes.text, signaturePng: png);
      var failed = 0;
      for (final p in _photos) {
        try {
          await repo.addProofPhoto(widget.transferId, await p.readAsBytes(), filename: p.name.isEmpty ? 'photo.jpg' : p.name);
        } catch (_) {
          failed++;
        }
      }
      if (!mounted) return;
      _snack(failed == 0 ? 'Proof of delivery saved' : 'Proof saved; $failed photo${failed == 1 ? '' : 's'} could not be sent', error: failed > 0);
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) _snack(e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text('Proof of delivery · ${widget.transferName}')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          TextField(
            controller: _name,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(labelText: 'Received by (name) *', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _phone,
            keyboardType: TextInputType.phone,
            decoration: const InputDecoration(labelText: 'Phone', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 12),
          TextField(
            controller: _notes,
            maxLines: 2,
            decoration: const InputDecoration(labelText: 'Notes (damage, missing items…)', border: OutlineInputBorder()),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              const Expanded(child: Text('Signature *', style: TextStyle(fontWeight: FontWeight.w600))),
              TextButton.icon(
                onPressed: _signature.isEmpty ? null : () => setState(() {
                  _signature.clear();
                  _version++;
                }),
                icon: const Icon(Icons.clear, size: 18),
                label: const Text('Clear'),
              ),
            ],
          ),
          LayoutBuilder(builder: (context, constraints) {
            _padSize = Size(constraints.maxWidth, 180);
            return Container(
              height: 180,
              decoration: BoxDecoration(color: Colors.white, border: Border.all(color: Colors.grey.shade400), borderRadius: BorderRadius.circular(8)),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: GestureDetector(
                  onPanStart: (d) => setState(() {
                    _signature.start(d.localPosition);
                    _version++;
                  }),
                  onPanUpdate: (d) => setState(() {
                    _signature.extend(d.localPosition);
                    _version++;
                  }),
                  child: CustomPaint(painter: SignaturePainter(_signature, _version), size: Size.infinite),
                ),
              ),
            );
          }),
          const SizedBox(height: 16),
          Text('Photos (${_photos.length}/$maxProofPhotos)', style: const TextStyle(fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (var i = 0; i < _photos.length; i++)
                Chip(
                  avatar: const Icon(Icons.photo, size: 18),
                  label: Text('Photo ${i + 1}'),
                  onDeleted: () => setState(() => _photos.removeAt(i)),
                  deleteButtonTooltipMessage: 'Remove photo ${i + 1}',
                ),
              if (_photos.length < maxProofPhotos)
                ActionChip(avatar: const Icon(Icons.photo_camera_outlined, size: 18), label: const Text('Take photo'), onPressed: _takePhoto),
            ],
          ),
        ],
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: FilledButton.icon(
            onPressed: _saving ? null : _save,
            icon: _saving ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.verified_outlined),
            label: const Text('Save proof of delivery'),
          ),
        ),
      ),
    );
  }
}
