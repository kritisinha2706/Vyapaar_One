import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../format.dart';
import '../theme.dart';
import '../widgets.dart';

/// Pure Dart catalogue item for M04 Dealer checkout.
class DealerCatalogueItem {
  const DealerCatalogueItem({
    required this.brand,
    required this.grade,
    required this.diameterMm,
    required this.sku,
    required this.unit,
    required this.rate,
  });

  final String brand;
  final String grade;
  final int diameterMm;
  final String sku;
  final String unit;

  /// Exact decimal unit rate string (e.g. "62000.00").
  final String rate;
}

/// Pure Dart cart line pairing a catalogue item with its ordered quantity.
class CartLine {
  const CartLine({
    required this.item,
    required this.quantity,
  });

  final DealerCatalogueItem item;
  final int quantity;

  String get amount {
    final unitPaise = _toPaise(item.rate);
    return _fromPaise(unitPaise * BigInt.from(quantity));
  }

  CartLine copyWith({int? quantity}) {
    return CartLine(
      item: item,
      quantity: quantity ?? this.quantity,
    );
  }
}

/// Server-reported price change requiring explicit dealer re-confirmation.
class RepriceChange {
  const RepriceChange({
    required this.sku,
    required this.oldRate,
    required this.newRate,
    required this.oldAmount,
    required this.newAmount,
  });

  final String sku;
  final String oldRate;
  final String newRate;
  final String oldAmount;
  final String newAmount;
}

// shortcut: truncates sub-paise digits beyond 2 decimals; upgrade if fractional rates appear.
BigInt _toPaise(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return BigInt.zero;
  final negative = trimmed.startsWith('-');
  final unsigned =
      negative || trimmed.startsWith('+') ? trimmed.substring(1) : trimmed;
  final dot = unsigned.indexOf('.');
  final wholeStr = dot == -1 ? unsigned : unsigned.substring(0, dot);
  final fracStr = dot == -1 ? '' : unsigned.substring(dot + 1);
  final whole = BigInt.tryParse(wholeStr.isEmpty ? '0' : wholeStr) ?? BigInt.zero;
  final fracPadded = fracStr.padRight(2, '0').substring(0, 2);
  final frac = BigInt.tryParse(fracPadded) ?? BigInt.zero;
  final total = whole * BigInt.from(100) + frac;
  return negative ? -total : total;
}

String _fromPaise(BigInt paise) {
  final negative = paise.isNegative;
  final abs = paise.abs();
  final hundred = BigInt.from(100);
  final whole = abs ~/ hundred;
  final frac = (abs % hundred).toString().padLeft(2, '0');
  return '${negative ? '-' : ''}$whole.$frac';
}

/// M04 · Dealer checkout with grouped catalogue, separated charges, and reprice gate.
class DealerCheckoutScreen extends StatefulWidget {
  const DealerCheckoutScreen({
    super.key,
    required this.catalogue,
    this.initialCart = const [],
    this.shipToAddress = 'Not specified',
    this.requestedDate = 'Not specified',
    this.freightPayer = 'To-pay (dealer)',
    this.knownCharges = '0.00',
    this.unresolvedCharges = const [],
    this.repriceChanges = const [],
    this.onSubmit,
    this.onSubmitWithDetails,
  });

  final List<DealerCatalogueItem> catalogue;
  final List<CartLine> initialCart;
  final String shipToAddress;
  final String requestedDate;
  final String freightPayer;

  /// Exact decimal string for known non-material charges.
  final String knownCharges;

  /// Human-readable labels for charges not yet finalized (freight, taxes, etc.).
  final List<String> unresolvedCharges;

  /// Non-empty when the server repriced the cart and needs fresh confirmation.
  final List<RepriceChange> repriceChanges;

  /// Submits non-zero cart lines and returns the server order reference.
  final Future<String> Function(List<CartLine> lines)? onSubmit;

  /// Submits non-zero cart lines with ship-to address and requested date.
  final Future<String> Function(
    List<CartLine> lines, {
    required String shipToAddress,
    required String requestedDate,
  })? onSubmitWithDetails;

  @override
  State<DealerCheckoutScreen> createState() => _DealerCheckoutScreenState();
}

class _DealerCheckoutScreenState extends State<DealerCheckoutScreen> {
  final Map<String, int> _quantities = {};
  final Map<String, TextEditingController> _controllers = {};
  late final TextEditingController _shipToController;
  late final TextEditingController _requestedDateController;
  bool _repriceConfirmed = false;
  bool _submitting = false;
  String? _submittedOrderRef;

  String get _shipToAddress {
    final value = _shipToController.text.trim();
    return value.isEmpty ? 'Not specified' : value;
  }

  String get _requestedDate {
    final value = _requestedDateController.text.trim();
    return value.isEmpty ? 'Not specified' : value;
  }

  @override
  void initState() {
    super.initState();
    _shipToController = TextEditingController(
      text: widget.shipToAddress == 'Not specified' ? '' : widget.shipToAddress,
    );
    _requestedDateController = TextEditingController(
      text: widget.requestedDate == 'Not specified' ? '' : widget.requestedDate,
    );
    for (final line in widget.initialCart) {
      _quantities[line.item.sku] = line.quantity < 0 ? 0 : line.quantity;
    }
    for (final item in widget.catalogue) {
      final qty = _quantities[item.sku] ?? 0;
      _quantities[item.sku] = qty;
      _controllers[item.sku] = TextEditingController(
        text: qty.toString(),
      );
    }
  }

  @override
  void dispose() {
    _shipToController.dispose();
    _requestedDateController.dispose();
    for (final controller in _controllers.values) {
      controller.dispose();
    }
    super.dispose();
  }

  void _setQuantity(String sku, int next, {bool updateController = true}) {
    final clamped = next < 0 ? 0 : next;
    setState(() {
      _quantities[sku] = clamped;
      if (updateController) {
        final ctrl = _controllers[sku];
        if (ctrl != null && ctrl.text != clamped.toString()) {
          ctrl.text = clamped.toString();
          ctrl.selection = TextSelection.collapsed(offset: ctrl.text.length);
        }
      }
    });
  }

  List<CartLine> get _activeLines {
    final lines = <CartLine>[];
    for (final item in widget.catalogue) {
      final qty = _quantities[item.sku] ?? 0;
      if (qty > 0) {
        lines.add(CartLine(item: item, quantity: qty));
      }
    }
    return lines;
  }

  String get _materialAmount {
    var total = BigInt.zero;
    for (final item in widget.catalogue) {
      final qty = _quantities[item.sku] ?? 0;
      if (qty > 0) {
        total += _toPaise(item.rate) * BigInt.from(qty);
      }
    }
    return _fromPaise(total);
  }

  bool get _needsRepriceConfirm =>
      widget.repriceChanges.isNotEmpty && !_repriceConfirmed;

  bool get _canSubmit =>
      _activeLines.isNotEmpty && !_needsRepriceConfirm && !_submitting;

  Map<String, List<DealerCatalogueItem>> _groupedCatalogue() {
    final groups = <String, List<DealerCatalogueItem>>{};
    for (final item in widget.catalogue) {
      final key = '${item.brand} · ${item.grade}';
      groups.putIfAbsent(key, () => []).add(item);
    }
    return groups;
  }

  Future<void> _handleSubmit() async {
    if (!_canSubmit) return;
    setState(() => _submitting = true);
    try {
      final lines = _activeLines;
      final ref = widget.onSubmitWithDetails != null
          ? await widget.onSubmitWithDetails!(
              lines,
              shipToAddress: _shipToAddress,
              requestedDate: _requestedDate,
            )
          : widget.onSubmit != null
              ? await widget.onSubmit!(lines)
              : 'ORD-LOCAL';
      if (mounted) {
        setState(() => _submittedOrderRef = ref);
      }
    } catch (err) {
      if (mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Order submission failed: $err')),
        );
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_submittedOrderRef != null) {
      return _ReceiptView(
        orderRef: _submittedOrderRef!,
        materialAmount: _materialAmount,
        knownCharges: widget.knownCharges,
        unresolvedCharges: widget.unresolvedCharges,
        shipToAddress: _shipToAddress,
        requestedDate: _requestedDate,
        freightPayer: widget.freightPayer,
      );
    }

    if (widget.catalogue.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Dealer checkout')),
        body: const SafeArea(
          child: Center(
            child: Padding(
              padding: EdgeInsets.all(24),
              child: Text(
                'No products available in catalogue yet.',
                textAlign: TextAlign.center,
                style: TextStyle(color: AppTokens.muted, fontSize: 15),
              ),
            ),
          ),
        ),
      );
    }

    final groups = _groupedCatalogue();
    final materialAmount = _materialAmount;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Dealer checkout'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (widget.repriceChanges.isNotEmpty) ...[
              _RepriceBanner(
                changes: widget.repriceChanges,
                confirmed: _repriceConfirmed,
                onChanged: (checked) {
                  setState(() => _repriceConfirmed = checked ?? false);
                },
              ),
              const SizedBox(height: 14),
            ],
            for (final entry in groups.entries) ...[
              _BrandGradeCard(
                header: entry.key,
                items: entry.value,
                quantities: _quantities,
                controllers: _controllers,
                onIncrement: (sku) =>
                    _setQuantity(sku, (_quantities[sku] ?? 0) + 1),
                onDecrement: (sku) =>
                    _setQuantity(sku, (_quantities[sku] ?? 0) - 1),
                onChangedText: (sku, text) {
                  final parsed = int.tryParse(text.trim()) ?? 0;
                  _setQuantity(sku, parsed, updateController: false);
                },
              ),
              const SizedBox(height: 12),
            ],
            _ReviewSummaryCard(
              materialAmount: materialAmount,
              knownCharges: widget.knownCharges,
              unresolvedCharges: widget.unresolvedCharges,
              shipToController: _shipToController,
              requestedDateController: _requestedDateController,
              freightPayer: widget.freightPayer,
            ),
            const SizedBox(height: 16),
            SizedBox(
              width: double.infinity,
              height: AppTokens.primaryCtaHeight,
              child: FilledButton(
                key: const Key('dealer-submit-button'),
                onPressed: _canSubmit ? _handleSubmit : null,
                child: Text(
                  _submitting ? 'Submitting...' : 'Submit order',
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RepriceBanner extends StatelessWidget {
  const _RepriceBanner({
    required this.changes,
    required this.confirmed,
    required this.onChanged,
  });

  final List<RepriceChange> changes;
  final bool confirmed;
  final ValueChanged<bool?> onChanged;

  @override
  Widget build(BuildContext context) {
    return Material(
      key: const Key('dealer-reprice-banner'),
      color: AppTokens.warningTint,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppTokens.cardRadius),
        side: const BorderSide(color: AppTokens.warning, width: 1.5),
      ),
      child: Padding(
        padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Icon(Icons.warning_amber_rounded, color: AppTokens.warning),
              SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Prices updated — review and confirm',
                  style: TextStyle(
                    color: AppTokens.warning,
                    fontWeight: FontWeight.w700,
                    fontSize: 15,
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          for (final change in changes)
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    change.sku,
                    style: const TextStyle(
                      color: AppTokens.ink,
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                    ),
                  ),
                  Text(
                    'Rate: ${formatInr(change.oldRate)} → ${formatInr(change.newRate)}',
                    style: const TextStyle(
                      color: AppTokens.ink,
                      fontSize: 13,
                    ),
                  ),
                  Text(
                    'Amount: ${formatInr(change.oldAmount)} → ${formatInr(change.newAmount)}',
                    style: const TextStyle(
                      color: AppTokens.warning,
                      fontWeight: FontWeight.w600,
                      fontSize: 13,
                    ),
                  ),
                ],
              ),
            ),
          const Divider(color: AppTokens.cardBorder),
          CheckboxListTile(
            key: const Key('dealer-reprice-confirm-checkbox'),
            contentPadding: EdgeInsets.zero,
            controlAffinity: ListTileControlAffinity.leading,
            activeColor: AppTokens.primary,
            value: confirmed,
            onChanged: onChanged,
            title: const Text(
              'I confirm the revised prices and cart totals',
              style: TextStyle(
                color: AppTokens.ink,
                fontWeight: FontWeight.w600,
                fontSize: 14,
              ),
            ),
          ),
        ],
        ),
      ),
    );
  }
}

class _BrandGradeCard extends StatelessWidget {
  const _BrandGradeCard({
    required this.header,
    required this.items,
    required this.quantities,
    required this.controllers,
    required this.onIncrement,
    required this.onDecrement,
    required this.onChangedText,
  });

  final String header;
  final List<DealerCatalogueItem> items;
  final Map<String, int> quantities;
  final Map<String, TextEditingController> controllers;
  final ValueChanged<String> onIncrement;
  final ValueChanged<String> onDecrement;
  final void Function(String sku, String value) onChangedText;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Container(
                  width: 34,
                  height: 34,
                  decoration: BoxDecoration(
                    color: AppTokens.softMint,
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: const Icon(
                    Icons.layers_outlined,
                    size: 18,
                    color: AppTokens.primaryEmerald,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    header,
                    style: const TextStyle(
                      color: AppTokens.ink,
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            for (var i = 0; i < items.length; i++) ...[
              if (i > 0) const Divider(height: 20, color: AppTokens.cardBorder),
              _DiameterRow(
                item: items[i],
                quantity: quantities[items[i].sku] ?? 0,
                controller: controllers[items[i].sku]!,
                onIncrement: () => onIncrement(items[i].sku),
                onDecrement: () => onDecrement(items[i].sku),
                onChangedText: (val) => onChangedText(items[i].sku, val),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _DiameterRow extends StatelessWidget {
  const _DiameterRow({
    required this.item,
    required this.quantity,
    required this.controller,
    required this.onIncrement,
    required this.onDecrement,
    required this.onChangedText,
  });

  final DealerCatalogueItem item;
  final int quantity;
  final TextEditingController controller;
  final VoidCallback onIncrement;
  final VoidCallback onDecrement;
  final ValueChanged<String> onChangedText;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Text(
              '${item.diameterMm} mm',
              style: const TextStyle(
                color: AppTokens.ink,
                fontWeight: FontWeight.w700,
                fontSize: 15,
              ),
            ),
            Text(
              '${formatInr(item.rate)} / ${item.unit}',
              style: const TextStyle(
                color: AppTokens.muted,
                fontWeight: FontWeight.w600,
                fontSize: 13,
              ),
            ),
          ],
        ),
        const SizedBox(height: 4),
        Text(
          item.sku,
          style: const TextStyle(
            color: AppTokens.muted,
            fontSize: 12,
          ),
        ),
        const SizedBox(height: 8),
        Row(
          children: [
            SizedBox(
              width: AppTokens.minTouchTarget,
              height: AppTokens.minTouchTarget,
              child: OutlinedButton(
                key: Key('dealer-dec-${item.sku}'),
                style: OutlinedButton.styleFrom(padding: EdgeInsets.zero),
                onPressed: quantity > 0 ? onDecrement : null,
                child: const Icon(Icons.remove, semanticLabel: 'Decrease quantity'),
              ),
            ),
            const SizedBox(width: 8),
            SizedBox(
              width: 84,
              child: TextField(
                key: Key('dealer-qty-${item.sku}'),
                controller: controller,
                textAlign: TextAlign.center,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                onChanged: onChangedText,
                decoration: InputDecoration(
                  contentPadding: const EdgeInsets.symmetric(
                    horizontal: 8,
                    vertical: 10,
                  ),
                  suffixText: item.unit,
                ),
              ),
            ),
            const SizedBox(width: 8),
            SizedBox(
              width: AppTokens.minTouchTarget,
              height: AppTokens.minTouchTarget,
              child: OutlinedButton(
                key: Key('dealer-inc-${item.sku}'),
                style: OutlinedButton.styleFrom(padding: EdgeInsets.zero),
                onPressed: onIncrement,
                child: const Icon(Icons.add, semanticLabel: 'Increase quantity'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _ReviewSummaryCard extends StatelessWidget {
  const _ReviewSummaryCard({
    required this.materialAmount,
    required this.knownCharges,
    required this.unresolvedCharges,
    required this.shipToController,
    required this.requestedDateController,
    required this.freightPayer,
  });

  final String materialAmount;
  final String knownCharges;
  final List<String> unresolvedCharges;
  final TextEditingController shipToController;
  final TextEditingController requestedDateController;
  final String freightPayer;

  @override
  Widget build(BuildContext context) {
    return Card(
      key: const Key('dealer-review-card'),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Order review',
              style: TextStyle(
                color: AppTokens.ink,
                fontWeight: FontWeight.w700,
                fontSize: 16,
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              key: const Key('dealer-ship-to-field'),
              controller: shipToController,
              decoration: const InputDecoration(
                labelText: 'Ship-to address',
                hintText: 'Enter delivery address',
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              key: const Key('dealer-requested-date-field'),
              controller: requestedDateController,
              decoration: const InputDecoration(
                labelText: 'Requested date',
                hintText: 'e.g. 2026-12-31',
              ),
            ),
            const SizedBox(height: 10),
            _SummaryRow(label: 'Freight payer', value: freightPayer),
            const Divider(height: 20, color: AppTokens.cardBorder),
            _AmountRow(
              label: 'Material amount',
              value: formatInr(materialAmount),
              valueKey: const Key('dealer-material-amount'),
              emphasize: true,
            ),
            const SizedBox(height: 6),
            _AmountRow(
              label: 'Known charges',
              value: formatInr(knownCharges),
              valueKey: const Key('dealer-known-charges'),
            ),
            const SizedBox(height: 10),
            Container(
              key: const Key('dealer-unresolved-charges'),
              width: double.infinity,
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: AppTokens.surface,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: AppTokens.cardBorder),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(
                    children: [
                      Icon(
                        Icons.info_outline,
                        size: 16,
                        color: AppTokens.warning,
                      ),
                      SizedBox(width: 6),
                      Text(
                        'Unresolved charges',
                        style: TextStyle(
                          color: AppTokens.warning,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  if (unresolvedCharges.isEmpty)
                    const Text(
                      'None',
                      style: TextStyle(color: AppTokens.muted, fontSize: 13),
                    )
                  else
                    for (final charge in unresolvedCharges)
                      Text(
                        '• $charge',
                        style: const TextStyle(
                          color: AppTokens.ink,
                          fontSize: 13,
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

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 120,
            child: Text(
              label,
              style: const TextStyle(color: AppTokens.muted, fontSize: 13),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(
                color: AppTokens.ink,
                fontWeight: FontWeight.w500,
                fontSize: 13,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _AmountRow extends StatelessWidget {
  const _AmountRow({
    required this.label,
    required this.value,
    this.valueKey,
    this.emphasize = false,
  });

  final String label;
  final String value;
  final Key? valueKey;
  final bool emphasize;

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          label,
          style: TextStyle(
            color: emphasize ? AppTokens.ink : AppTokens.muted,
            fontWeight: emphasize ? FontWeight.w700 : FontWeight.w500,
            fontSize: emphasize ? 15 : 14,
          ),
        ),
        Text(
          value,
          key: valueKey,
          style: TextStyle(
            color: AppTokens.ink,
            fontWeight: FontWeight.w700,
            fontSize: emphasize ? 16 : 14,
          ),
        ),
      ],
    );
  }
}

class _ReceiptView extends StatelessWidget {
  const _ReceiptView({
    required this.orderRef,
    required this.materialAmount,
    required this.knownCharges,
    required this.unresolvedCharges,
    required this.shipToAddress,
    required this.requestedDate,
    required this.freightPayer,
  });

  final String orderRef;
  final String materialAmount;
  final String knownCharges;
  final List<String> unresolvedCharges;
  final String shipToAddress;
  final String requestedDate;
  final String freightPayer;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Order receipt')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            HeroMetricCard(
              key: const Key('dealer-receipt-card'),
              label: 'Awaiting approval',
              value: 'Order reference: $orderRef',
              valueKey: const Key('dealer-order-ref'),
              valueColor: AppTokens.accentLime,
              badge: const PillBadge(
                label: 'Submitted',
                color: AppTokens.onAccentLime,
                backgroundColor: AppTokens.accentLime,
              ),
              subtitle: 'Ship-to: $shipToAddress · Requested: $requestedDate',
              footerLabel: 'Material amount',
              footerValue: formatInr(materialAmount),
            ),
            const SizedBox(height: 14),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _SummaryRow(label: 'Ship-to address', value: shipToAddress),
                    _SummaryRow(label: 'Requested date', value: requestedDate),
                    _SummaryRow(label: 'Freight payer', value: freightPayer),
                    const Divider(height: 20, color: AppTokens.cardBorder),
                    _AmountRow(
                      label: 'Known charges',
                      value: formatInr(knownCharges),
                    ),
                    if (unresolvedCharges.isNotEmpty) ...[
                      const SizedBox(height: 10),
                      const Text(
                        'Unresolved charges',
                        style: TextStyle(
                          color: AppTokens.warning,
                          fontWeight: FontWeight.w700,
                          fontSize: 13,
                        ),
                      ),
                      for (final charge in unresolvedCharges)
                        Text(
                          '• $charge',
                          style: const TextStyle(
                            color: AppTokens.ink,
                            fontSize: 13,
                          ),
                        ),
                    ],
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
