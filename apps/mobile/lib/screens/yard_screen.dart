import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../theme.dart';
import '../widgets.dart';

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

/// M03 · Yard dispatch form with offline draft recovery and weighbridge guards (Y06).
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
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 16),
            child: PillBadge(
              label: 'Draft Saved',
              color: AppTokens.onSoftMint,
              backgroundColor: AppTokens.softMint,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                children: [
                  // Vehicle Number Card (Y06)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text(
                            'Vehicle number / वाहन संख्या',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppTokens.muted,
                            ),
                          ),
                          const SizedBox(height: 8),
                          TextField(
                            key: const Key('yard-vehicle-input'),
                            controller: _vehicleController,
                            textCapitalization: TextCapitalization.characters,
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              fontSize: 16,
                              letterSpacing: 0.4,
                            ),
                            onChanged: (_) => _updateDraft(),
                            decoration: InputDecoration(
                              hintText: 'e.g. MH-12-AB-1234',
                              filled: true,
                              fillColor: AppTokens.surfaceSecondary,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide.none,
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide.none,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Y06 Dark Emerald Net Weight Hero Card
                  HeroMetricCard(
                    label: 'Net weight / शुद्ध वजन',
                    value: net == null ? '—' : '$net kg',
                    valueKey: const Key('yard-net-preview'),
                    valueColor: net != null && net <= 0
                        ? const Color(0xFFFF8A8A)
                        : AppTokens.accentLime,
                    badge: const PillBadge(
                      label: 'Gross - Tare',
                      color: AppTokens.onAccentLime,
                      backgroundColor: AppTokens.accentLime,
                    ),
                    subtitle:
                        '${widget.orderedKg} kg ordered · $tripKg kg this trip · $remainingKg kg remaining',
                  ),
                  const SizedBox(height: 12),

                  // Gross & Tare Cards (Y06)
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
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              Expanded(
                                child: TextField(
                                  key: const Key('yard-gross-input'),
                                  controller: _grossController,
                                  keyboardType: TextInputType.number,
                                  inputFormatters: [
                                    FilteringTextInputFormatter.digitsOnly,
                                  ],
                                  style: const TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w700,
                                    fontFeatures: AppTokens.tabular,
                                  ),
                                  onChanged: (_) => _updateDraft(),
                                  decoration: InputDecoration(
                                    labelText: 'Gross kg / कुल',
                                    filled: true,
                                    fillColor: AppTokens.surfaceSecondary,
                                    border: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide.none,
                                    ),
                                    enabledBorder: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide.none,
                                    ),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: TextField(
                                  key: const Key('yard-tare-input'),
                                  controller: _tareController,
                                  keyboardType: TextInputType.number,
                                  inputFormatters: [
                                    FilteringTextInputFormatter.digitsOnly,
                                  ],
                                  style: const TextStyle(
                                    fontSize: 18,
                                    fontWeight: FontWeight.w700,
                                    fontFeatures: AppTokens.tabular,
                                  ),
                                  onChanged: (_) => _updateDraft(),
                                  decoration: InputDecoration(
                                    labelText: 'Tare kg / टेयर',
                                    filled: true,
                                    fillColor: AppTokens.surfaceSecondary,
                                    border: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide.none,
                                    ),
                                    enabledBorder: OutlineInputBorder(
                                      borderRadius: BorderRadius.circular(12),
                                      borderSide: BorderSide.none,
                                    ),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          if (grossTareError != null) ...[
                            const SizedBox(height: 10),
                            StatusBanner(
                              icon: Icons.error_outline_rounded,
                              label: grossTareError,
                              color: AppTokens.error,
                              backgroundColor: AppTokens.errorTint,
                            ),
                            // Preserved key for widget tests
                            SizedBox.shrink(
                              child: Text(
                                grossTareError,
                                key: const Key('yard-gross-tare-error'),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Allocated kg Card
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          TextField(
                            key: const Key('yard-allocated-input'),
                            controller: _allocatedController,
                            keyboardType: TextInputType.number,
                            inputFormatters: [
                              FilteringTextInputFormatter.digitsOnly,
                            ],
                            style: const TextStyle(
                              fontSize: 18,
                              fontWeight: FontWeight.w700,
                              fontFeatures: AppTokens.tabular,
                            ),
                            onChanged: (_) => _updateDraft(),
                            decoration: InputDecoration(
                              labelText: 'Allocated kg / आवंटित वजन',
                              filled: true,
                              fillColor: AppTokens.surfaceSecondary,
                              border: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide.none,
                              ),
                              enabledBorder: OutlineInputBorder(
                                borderRadius: BorderRadius.circular(12),
                                borderSide: BorderSide.none,
                              ),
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
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 12),

                  // Kanta Slip Card (Y06)
                  Card(
                    child: CheckboxListTile(
                      contentPadding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 4,
                      ),
                      activeColor: AppTokens.primaryEmerald,
                      secondary: Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: AppTokens.softMint,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: const Icon(
                          Icons.camera_alt_outlined,
                          color: AppTokens.primaryEmerald,
                        ),
                      ),
                      title: const Text(
                        'Weighbridge slip attached / पर्ची संलग्न',
                        style: TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 14,
                        ),
                      ),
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
                  ),
                ],
              ),
            ),

            // Y06 Sticky Bottom Action Bar
            Container(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(top: BorderSide(color: AppTokens.cardBorder)),
              ),
              child: Row(
                children: [
                  Expanded(
                    flex: 2,
                    child: OutlinedButton(
                      key: const Key('yard-save-draft-button'),
                      style: OutlinedButton.styleFrom(
                        minimumSize:
                            const Size(0, AppTokens.primaryCtaHeight),
                      ),
                      onPressed: _saveDraftExplicitly,
                      child: const FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text('Save draft / ड्राफ्ट सहेजें'),
                      ),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    flex: 3,
                    child: FilledButton(
                      key: const Key('yard-confirm-button'),
                      onPressed: _isValid && !_submitting ? _handleConfirm : null,
                      child: const FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text('Confirm dispatch / प्रेषण की पुष्टि करें'),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
