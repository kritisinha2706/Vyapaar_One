import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class InventoryScreen extends ConsumerWidget {
  const InventoryScreen({super.key});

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

    return Scaffold(
      appBar: AppBar(title: const Text('Inventory')),
      body: SafeArea(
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
                  ? rawItems.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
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
                      'Record opening stock or receipts to populate balances.',
                      textAlign: TextAlign.center,
                      style: TextStyle(color: AppTokens.muted),
                    ),
                  ],
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.all(16),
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
                                'Physical: $physical${unit.isEmpty ? '' : ' $unit'}',
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: AppTokens.ink,
                                ),
                              ),
                              Text(
                                'Reserved: $reserved',
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppTokens.muted,
                                ),
                              ),
                              Text(
                                'Damaged: $damaged',
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: AppTokens.warning,
                                ),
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
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: AppTokens.muted,
                                  ),
                                ),
                              if (poPending != null)
                                Text(
                                  'PO pending: $poPending',
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: AppTokens.muted,
                                  ),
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
    );
  }
}
