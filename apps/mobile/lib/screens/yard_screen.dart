import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme.dart';

/// Pure Dart draft state for M03 Yard dispatch offline recovery (T23).
class YardDraft {
  const YardDraft({
    required this.localId,
    this.vehicleNo = '',
    this.grossKg,
    this.tareKg,
    this.allocatedKg,
    this.remainingKg = 0,
    this.slipAttached = false,
    this.lastSavedAt,
  });

  final String localId;
  final String vehicleNo;
  final int? grossKg;
  final int? tareKg;
  final int? allocatedKg;
  final int remainingKg;
  final bool slipAttached;
  final DateTime? lastSavedAt;

  /// Net weight is strictly gross - tare; never auto-swaps invalid entries.
  int? get netKg {
    if (grossKg == null || tareKg == null) return null;
    return grossKg! - tareKg!;
  }

  YardDraft copyWith({
    String? localId,
    String? vehicleNo,
    int? grossKg,
    bool clearGross = false,
    int? tareKg,
    bool clearTare = false,
    int? allocatedKg,
    bool clearAllocated = false,
    int? remainingKg,
    bool? slipAttached,
    DateTime? lastSavedAt,
  }) {
    return YardDraft(
      localId: localId ?? this.localId,
      vehicleNo: vehicleNo ?? this.vehicleNo,
      grossKg: clearGross ? null : (grossKg ?? this.grossKg),
      tareKg: clearTare ? null : (tareKg ?? this.tareKg),
      allocatedKg: clearAllocated ? null : (allocatedKg ?? this.allocatedKg),
      remainingKg: remainingKg ?? this.remainingKg,
      slipAttached: slipAttached ?? this.slipAttached,
      lastSavedAt: lastSavedAt ?? this.lastSavedAt,
    );
  }
}

/// M03 · Yard dispatch form with offline draft recovery and weighbridge guards.
class YardScreen extends StatefulWidget {
  const YardScreen({
    super.key,
    this.initialDraft,
    this.orderedKg = 500,
    this.holdNoticePresent = false,
    this.onSaveDraft,
    this.onSubmit,
  });

  final YardDraft? initialDraft;
  final int orderedKg;
  final bool holdNoticePresent;
  final ValueChanged<YardDraft>? onSaveDraft;
  final Future<void> Function(YardDraft draft)? onSubmit;

  @override
  State<YardScreen> createState() => _YardScreenState();
}

class _YardScreenState extends State<YardScreen> {
  late final TextEditingController _vehicleController;
  late final TextEditingController _grossController;
  late final TextEditingController _tareController;
  late final TextEditingController _allocatedController;
  late YardDraft _draft;
  bool _submitting = false;

  @override
  void initState() {
    super.initState();
    final initial = widget.initialDraft;
    _draft = initial ??
        YardDraft(
          localId: 'draft-${DateTime.now().microsecondsSinceEpoch}',
          remainingKg: widget.orderedKg,
        );
    _vehicleController = TextEditingController(text: _draft.vehicleNo);
    _grossController = TextEditingController(
      text: _draft.grossKg?.toString() ?? '',
    );
    _tareController = TextEditingController(
      text: _draft.tareKg?.toString() ?? '',
    );
    _allocatedController = TextEditingController(
      text: _draft.allocatedKg?.toString() ?? '',
    );
  }

  @override
  void dispose() {
    _vehicleController.dispose();
    _grossController.dispose();
    _tareController.dispose();
    _allocatedController.dispose();
    super.dispose();
  }

  int? _parseKg(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return null;
    return int.tryParse(trimmed);
  }

  int _computeRemaining(int? allocatedKg) {
    return widget.orderedKg - (allocatedKg ?? 0);
  }

  void _updateDraft({bool persist = true}) {
    final gross = _parseKg(_grossController.text);
    final tare = _parseKg(_tareController.text);
    final allocated = _parseKg(_allocatedController.text);

    setState(() {
      _draft = _draft.copyWith(
        vehicleNo: _vehicleController.text.trim(),
        grossKg: gross,
        clearGross: gross == null,
        tareKg: tare,
        clearTare: tare == null,
        allocatedKg: allocated,
        clearAllocated: allocated == null,
        remainingKg: _computeRemaining(allocated),
        lastSavedAt: persist ? DateTime.now() : _draft.lastSavedAt,
      );
    });

    if (persist) {
      widget.onSaveDraft?.call(_draft);
    }
  }

  void _saveDraftExplicitly() {
    _updateDraft(persist: true);
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Draft saved locally / ड्राफ्ट सहेजा गया')),
    );
  }

  Future<void> _handleConfirm() async {
    if (!_isValid || _submitting) return;
    setState(() => _submitting = true);
    try {
      await widget.onSubmit?.call(_draft);
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Dispatch failed: $err')),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  int? get _netKg => _draft.netKg;

  String? get _grossTareError {
    final gross = _draft.grossKg;
    final tare = _draft.tareKg;
    if (gross == null || tare == null) return null;
    if (gross <= tare) {
      return 'Gross weight must be greater than tare weight / कुल वजन टेयर से अधिक होना चाहिए';
    }
    return null;
  }

  // T19: surface unallocated kg discrepancy when net > allocated.
  int get _unallocatedKg {
    final net = _netKg;
    final allocated = _draft.allocatedKg;
    if (net == null || allocated == null || net <= 0) return 0;
    return net - allocated;
  }

  // T21: block excess allocation beyond ordered quantity without hold notice.
  bool get _isExcessBlocked {
    final allocated = _draft.allocatedKg;
    if (allocated == null) return false;
    return allocated > widget.orderedKg && !widget.holdNoticePresent;
  }

  bool get _isValid {
    return _draft.vehicleNo.isNotEmpty &&
        _draft.grossKg != null &&
        _draft.tareKg != null &&
        _draft.grossKg! > _draft.tareKg! &&
        _draft.allocatedKg != null &&
        _draft.allocatedKg! > 0 &&
        !_isExcessBlocked &&
        _unallocatedKg == 0;
  }

  @override
  Widget build(BuildContext context) {
    final net = _netKg;
    final tripKg = _draft.allocatedKg ?? 0;
    final remainingKg = _draft.remainingKg;
    final grossTareError = _grossTareError;
    final unallocated = _unallocatedKg;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Yard dispatch / यार्ड प्रेषण'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'Order progress · Remaining / शेष',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppTokens.muted,
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${widget.orderedKg} kg ordered · $tripKg kg this trip · $remainingKg kg remaining',
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        color: AppTokens.ink,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              key: const Key('yard-vehicle-input'),
              controller: _vehicleController,
              textCapitalization: TextCapitalization.characters,
              onChanged: (_) => _updateDraft(),
              decoration: const InputDecoration(
                labelText: 'Vehicle number / वाहन संख्या',
                hintText: 'e.g. MH-12-AB-1234',
              ),
            ),
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('yard-gross-input'),
                    controller: _grossController,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    onChanged: (_) => _updateDraft(),
                    decoration: const InputDecoration(
                      labelText: 'Gross kg / कुल',
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: TextField(
                    key: const Key('yard-tare-input'),
                    controller: _tareController,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    onChanged: (_) => _updateDraft(),
                    decoration: const InputDecoration(
                      labelText: 'Tare kg / टेयर',
                    ),
                  ),
                ),
              ],
            ),
            if (grossTareError != null) ...[
              const SizedBox(height: 8),
              Text(
                grossTareError,
                key: const Key('yard-gross-tare-error'),
                style: const TextStyle(
                  color: AppTokens.error,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ],
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      'Net weight / शुद्ध वजन',
                      style: TextStyle(
                        fontWeight: FontWeight.w600,
                        color: AppTokens.muted,
                      ),
                    ),
                    Text(
                      net == null ? '—' : '$net kg',
                      key: const Key('yard-net-preview'),
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: net != null && net <= 0
                            ? AppTokens.error
                            : AppTokens.ink,
                      ),
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('yard-allocated-input'),
              controller: _allocatedController,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              onChanged: (_) => _updateDraft(),
              decoration: const InputDecoration(
                labelText: 'Allocated kg / आवंटित वजन',
              ),
            ),
            if (unallocated > 0) ...[
              const SizedBox(height: 8),
              Text(
                '$unallocated kg unallocated / $unallocated किग्रा अवंटित नहीं',
                key: const Key('yard-unallocated-warning'),
                style: const TextStyle(
                  color: AppTokens.warning,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ],
            if (unallocated < 0) ...[
              const SizedBox(height: 8),
              const Text(
                'Allocated kg cannot exceed net weight / आवंटित वजन शुद्ध वजन से अधिक नहीं हो सकता',
                key: Key('yard-allocated-exceeds-net-error'),
                style: TextStyle(
                  color: AppTokens.error,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ],
            if (_isExcessBlocked) ...[
              const SizedBox(height: 8),
              const Text(
                'Excess over ordered quantity blocked without hold notice / होल्ड सूचना के बिना अतिरिक्त प्रेषण अवरुद्ध',
                key: Key('yard-excess-error'),
                style: TextStyle(
                  color: AppTokens.error,
                  fontWeight: FontWeight.w600,
                  fontSize: 13,
                ),
              ),
            ],
            const SizedBox(height: 12),
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Weighbridge slip attached / पर्ची संलग्न'),
              value: _draft.slipAttached,
              onChanged: (checked) {
                setState(() {
                  _draft = _draft.copyWith(
                    slipAttached: checked ?? false,
                    lastSavedAt: DateTime.now(),
                  );
                });
                widget.onSaveDraft?.call(_draft);
              },
            ),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              height: AppTokens.minTouchTarget,
              child: OutlinedButton(
                key: const Key('yard-save-draft-button'),
                onPressed: _saveDraftExplicitly,
                child: const Text('Save draft / ड्राफ्ट सहेजें'),
              ),
            ),
            const SizedBox(height: 10),
            SizedBox(
              width: double.infinity,
              height: AppTokens.minTouchTarget,
              child: FilledButton(
                key: const Key('yard-confirm-button'),
                onPressed: _isValid && !_submitting ? _handleConfirm : null,
                child: const Text('Confirm dispatch / प्रेषण की पुष्टि करें'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
