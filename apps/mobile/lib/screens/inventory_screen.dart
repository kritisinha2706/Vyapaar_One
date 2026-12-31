import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../action_form_sheet.dart';
import '../api_client.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

const Set<String> _inventoryWriteRoles = {'OWNER', 'ACCOUNTANT', 'YARD'};

class InventoryScreen extends ConsumerWidget {
  const InventoryScreen({super.key});

  VyapaarApiClient _client(WidgetRef ref) {
    final c = ref.read(pilotApiClientProvider);
    if (c is VyapaarApiClient) return c;
    throw const PilotApiException(
      code: 'UNSUPPORTED_CLIENT',
      message: 'This client does not support inventory operations.',
    );
  }

  void _done(BuildContext context, WidgetRef ref, ScopeKey scope, String msg) {
    ref.invalidate(inventoryBalancesProvider(scope));
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    }
  }

  Future<void> _addOpening(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Add opening stock',
      subtitle: 'Company: ${s.company}',
      submitLabel: 'Save stock',
      fields: const [
        ActionField(name: 'godown', label: 'Godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'sellable', label: 'Sellable qty', hint: '100', isDecimal: true),
        ActionField(
          name: 'damaged',
          label: 'Damaged qty',
          initialValue: '0',
          required: false,
          isDecimal: true,
          allowZero: true,
        ),
      ],
      onSubmit: (v) async {
        await _client(ref).recordInventoryOpening(
          token: s.token,
          company: s.company,
          body: {
            'godown': v['godown'],
            'sku': v['sku'],
            'sellable': v['sellable'],
            'damaged': (v['damaged'] ?? '').isEmpty ? '0' : v['damaged'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Stock added');
  }

  Future<void> _recordDamage(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Record damaged stock',
      fields: const [
        ActionField(name: 'godown', label: 'Godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'qty', label: 'Damaged qty', hint: '5', isDecimal: true),
        ActionField(name: 'note', label: 'Note', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).recordInventoryDamage(
          token: s.token,
          company: s.company,
          body: {
            'godown': v['godown'],
            'sku': v['sku'],
            'qty': v['qty'],
            if ((v['note'] ?? '').isNotEmpty) 'note': v['note'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Damage recorded');
  }

  Future<void> _disposeDamage(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Dispose damaged stock',
      fields: const [
        ActionField(name: 'godown', label: 'Godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'qty', label: 'Qty to dispose', hint: '5', isDecimal: true),
        ActionField(name: 'note', label: 'Note', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).disposeInventoryDamage(
          token: s.token,
          company: s.company,
          body: {
            'godown': v['godown'],
            'sku': v['sku'],
            'qty': v['qty'],
            if ((v['note'] ?? '').isNotEmpty) 'note': v['note'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Damaged stock disposed');
  }

  Future<void> _createPo(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Create purchase order',
      fields: const [
        ActionField(name: 'supplier', label: 'Supplier code', hint: 'SUP-01', uppercase: true, required: false),
        ActionField(name: 'godown', label: 'Godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'orderedQty', label: 'Ordered qty', hint: '50', isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).createPurchaseOrder(
          token: s.token,
          company: s.company,
          body: {
            'godown': v['godown'],
            'sku': v['sku'],
            'orderedQty': v['orderedQty'],
            if ((v['supplier'] ?? '').isNotEmpty) 'supplier': v['supplier'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Purchase order created');
  }

  Future<void> _receivePo(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Receive purchase order',
      fields: const [
        ActionField(name: 'poId', label: 'PO ID'),
        ActionField(name: 'supplierDoc', label: 'Supplier challan / invoice no.'),
        ActionField(name: 'acceptedQty', label: 'Accepted qty', isDecimal: true),
        ActionField(name: 'damagedQty', label: 'Damaged qty', initialValue: '0', required: false, isDecimal: true, allowZero: true),
      ],
      onSubmit: (v) async {
        await _client(ref).receivePurchaseOrder(
          token: s.token,
          company: s.company,
          purchaseOrderId: v['poId']!,
          body: {
            'supplierDoc': v['supplierDoc'],
            'acceptedQty': v['acceptedQty'],
            'damagedQty': (v['damagedQty'] ?? '').isEmpty ? '0' : v['damagedQty'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'PO receipt recorded');
  }

  Future<void> _createTransfer(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Create transfer',
      fields: const [
        ActionField(name: 'sourceGodown', label: 'From godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'destinationGodown', label: 'To godown', initialValue: 'B', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'qty', label: 'Qty', isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).createTransfer(
          token: s.token,
          company: s.company,
          body: {
            'sourceGodown': v['sourceGodown'],
            'destinationGodown': v['destinationGodown'],
            'sku': v['sku'],
            'qty': v['qty'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Transfer created');
  }

  Future<void> _shipTransfer(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Ship transfer',
      fields: const [
        ActionField(name: 'transferId', label: 'Transfer ID'),
        ActionField(name: 'qty', label: 'Qty', required: false, isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).shipTransfer(
          token: s.token,
          company: s.company,
          transferId: v['transferId']!,
          body: {if ((v['qty'] ?? '').isNotEmpty) 'qty': v['qty']},
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Transfer shipped');
  }

  Future<void> _receiveTransfer(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Receive transfer',
      fields: const [
        ActionField(name: 'transferId', label: 'Transfer ID'),
        ActionField(name: 'receivedQty', label: 'Received qty', isDecimal: true, allowZero: true),
        ActionField(name: 'damagedQty', label: 'Damaged qty', initialValue: '0', required: false, isDecimal: true, allowZero: true),
        ActionField(name: 'lossApprovedQty', label: 'Approved loss qty', initialValue: '0', required: false, isDecimal: true, allowZero: true),
      ],
      onSubmit: (v) async {
        await _client(ref).receiveTransfer(
          token: s.token,
          company: s.company,
          transferId: v['transferId']!,
          body: {
            'receivedQty': v['receivedQty'],
            'damagedQty': (v['damagedQty'] ?? '').isEmpty ? '0' : v['damagedQty'],
            'lossApprovedQty': (v['lossApprovedQty'] ?? '').isEmpty ? '0' : v['lossApprovedQty'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Transfer received');
  }

  Future<void> _createCount(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'New stock count',
      fields: const [
        ActionField(name: 'godown', label: 'Godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'countedQty', label: 'Counted qty', isDecimal: true, allowZero: true),
        ActionField(name: 'note', label: 'Note', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).createCount(
          token: s.token,
          company: s.company,
          body: {
            'godown': v['godown'],
            'sku': v['sku'],
            'countedQty': v['countedQty'],
            if ((v['note'] ?? '').isNotEmpty) 'note': v['note'],
          },
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Stock count recorded');
  }

  Future<void> _approveCount(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Approve stock count',
      fields: const [ActionField(name: 'countId', label: 'Count ID')],
      onSubmit: (v) async {
        await _client(ref).approveCount(
          token: s.token,
          company: s.company,
          countId: v['countId']!,
        );
      },
    );
    if (ok && context.mounted) _done(context, ref, scope, 'Stock count approved');
  }

  Future<void> _rebuildCheck(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
  ) async {
    try {
      final res = await _client(ref).rebuildCheckInventory(
        token: s.token,
        company: s.company,
      );
      final ok = res['ok'] == true;
      final checked = res['checked'] ?? 0;
      final mismatches = res['mismatches'] is List ? (res['mismatches'] as List).length : 0;
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            ok
                ? 'Ledger rebuild passed ($checked checked)'
                : 'Mismatch found ($mismatches of $checked)',
          ),
        ),
      );
    } on PilotApiException catch (err) {
      if (!context.mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(err.message)),
      );
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final balancesAsync = ref.watch(inventoryBalancesProvider(scope));
    final canWrite = _inventoryWriteRoles.contains(session.role);

    return Scaffold(
      appBar: AppBar(title: const Text('Inventory')),
      floatingActionButton: canWrite
          ? FloatingActionButton.extended(
              key: const Key('add-stock-fab'),
              onPressed: () => _addOpening(context, ref, session, scope),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add stock'),
            )
          : null,
      body: SafeArea(
        child: Column(
          children: [
            if (canWrite)
              SizedBox(
                height: 52,
                child: ListView(
                  scrollDirection: Axis.horizontal,
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
                  children: [
                    ActionChip(
                      avatar: const Icon(Icons.report_problem_outlined, size: 16),
                      label: const Text('Damage'),
                      onPressed: () => _recordDamage(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.delete_outline, size: 16),
                      label: const Text('Dispose'),
                      onPressed: () => _disposeDamage(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.shopping_bag_outlined, size: 16),
                      label: const Text('New PO'),
                      onPressed: () => _createPo(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.move_to_inbox_outlined, size: 16),
                      label: const Text('Receive PO'),
                      onPressed: () => _receivePo(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.swap_horiz_rounded, size: 16),
                      label: const Text('Transfer'),
                      onPressed: () => _createTransfer(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      label: const Text('Ship trf'),
                      onPressed: () => _shipTransfer(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      label: const Text('Recv trf'),
                      onPressed: () => _receiveTransfer(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.fact_check_outlined, size: 16),
                      label: const Text('Count'),
                      onPressed: () => _createCount(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      label: const Text('Approve count'),
                      onPressed: () => _approveCount(context, ref, session, scope),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.verified_outlined, size: 16),
                      label: const Text('Rebuild check'),
                      onPressed: () => _rebuildCheck(context, ref, session),
                    ),
                  ],
                ),
              ),
            Expanded(
              child: RefreshIndicator(
                onRefresh: () async {
                  ref.invalidate(inventoryBalancesProvider(scope));
                  await ref
                      .read(inventoryBalancesProvider(scope).future)
                      .then<void>((_) {}, onError: (_) {});
                },
                child: balancesAsync.when(
                  skipLoadingOnReload: false,
                  skipLoadingOnRefresh: false,
                  loading: () => const Center(child: CircularProgressIndicator()),
                  error: (error, _) => ApiErrorView(
                    error: error,
                    fallbackTitle: 'Could not load inventory',
                    onRetry: () => ref.invalidate(inventoryBalancesProvider(scope)),
                  ),
                  data: (data) {
                    final rawItems = data['items'] ?? data['balances'];
                    final items = rawItems is List
                        ? rawItems
                            .whereType<Map>()
                            .map((e) => Map<String, dynamic>.from(e))
                            .toList()
                        : const <Map<String, dynamic>>[];

                    if (items.isEmpty) {
                      return ListView(
                        padding: const EdgeInsets.all(24),
                        children: const [
                          SizedBox(height: 60),
                          Icon(
                            Icons.inventory_2_outlined,
                            size: 42,
                            color: AppTokens.muted,
                          ),
                          SizedBox(height: 12),
                          Text(
                            'No inventory balances yet',
                            textAlign: TextAlign.center,
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w600,
                              color: AppTokens.ink,
                            ),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'Tap "Add stock" or use the actions above to populate balances.',
                            textAlign: TextAlign.center,
                            style: TextStyle(color: AppTokens.muted),
                          ),
                        ],
                      );
                    }

                    return ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                      itemCount: items.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (context, index) {
                        final item = items[index];
                        final sku = (item['sku'] ?? item['variantCode'] ?? '—').toString();
                        final godown = (item['godown'] ?? item['yard'] ?? '—').toString();
                        final unit = (item['unit'] ?? '').toString();
                        final physical = (item['sellable'] ?? item['physical'] ?? item['onHand'] ?? '0').toString();
                        final reserved = (item['reserved'] ?? '0').toString();
                        final damaged = (item['damaged'] ?? '0').toString();
                        final available = item['available']?.toString();
                        final inTransit = item['inTransit']?.toString();
                        final poPending = item['poPending']?.toString();

                        return Card(
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        sku,
                                        style: const TextStyle(
                                          fontSize: 16,
                                          fontWeight: FontWeight.w700,
                                          color: AppTokens.ink,
                                        ),
                                      ),
                                    ),
                                    Text(
                                      'Godown $godown',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        color: AppTokens.primary,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 8),
                                Wrap(
                                  spacing: 12,
                                  runSpacing: 4,
                                  children: [
                                    Text(
                                      'Sellable: $physical${unit.isEmpty ? '' : ' $unit'}',
                                      style: const TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w600,
                                        color: AppTokens.ink,
                                      ),
                                    ),
                                    Text(
                                      'Reserved: $reserved',
                                      style: const TextStyle(fontSize: 13, color: AppTokens.muted),
                                    ),
                                    Text(
                                      'Damaged: $damaged',
                                      style: const TextStyle(fontSize: 13, color: AppTokens.warning),
                                    ),
                                    if (available != null)
                                      Text(
                                        'Available: $available',
                                        style: const TextStyle(
                                          fontSize: 13,
                                          color: AppTokens.success,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    if (inTransit != null)
                                      Text(
                                        'In transit: $inTransit',
                                        style: const TextStyle(fontSize: 13, color: AppTokens.muted),
                                      ),
                                    if (poPending != null)
                                      Text(
                                        'PO pending: $poPending',
                                        style: const TextStyle(fontSize: 13, color: AppTokens.muted),
                                      ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
