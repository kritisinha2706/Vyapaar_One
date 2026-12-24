import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../format.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final ordersAsync = ref.watch(ordersProvider(scope));

    return Scaffold(
      appBar: AppBar(title: const Text('Orders')),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(ordersProvider(scope));
            await ref
                .read(ordersProvider(scope).future)
                .then<void>((_) {}, onError: (_) {});
          },
          child: ordersAsync.when(
            skipLoadingOnReload: false,
            skipLoadingOnRefresh: false,
            loading: () => const Center(child: CircularProgressIndicator()),
            error: (error, _) => ApiErrorView(
              error: error,
              fallbackTitle: 'Could not load orders',
              onRetry: () => ref.invalidate(ordersProvider(scope)),
            ),
            data: (data) {
              final rawItems = data['items'] ?? data['orders'];
              final items = rawItems is List
                  ? rawItems.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
                  : const <Map<String, dynamic>>[];

              if (items.isEmpty) {
                return ListView(
                  padding: const EdgeInsets.all(24),
                  children: const [
                    SizedBox(height: 60),
                    Icon(
                      Icons.assignment_outlined,
                      size: 42,
                      color: AppTokens.muted,
                    ),
                    SizedBox(height: 12),
                    Text(
                      'No orders found',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w600,
                        color: AppTokens.ink,
                      ),
                    ),
                  ],
                );
              }

              return ListView.separated(
                padding: const EdgeInsets.all(16),
                itemCount: items.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (context, index) {
                  final order = items[index];
                  final refNo = (order['number'] ?? order['id'] ?? '—').toString();
                  final status = (order['status'] ?? 'UNKNOWN').toString();
                  final party = (order['partyCode'] ?? order['party'] ?? '—').toString();
                  final total = order['totalAmount'] ?? order['total'];
                  final createdAt = order['createdAt']?.toString();
                  final lines = order['lines'];
                  final lineCount = lines is List ? lines.length : null;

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
                                  refNo,
                                  style: const TextStyle(
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                    color: AppTokens.ink,
                                  ),
                                ),
                              ),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 8,
                                  vertical: 4,
                                ),
                                decoration: BoxDecoration(
                                  color: const Color(0xFFEBF2FC),
                                  borderRadius: BorderRadius.circular(12),
                                ),
                                child: Text(
                                  status,
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w700,
                                    color: AppTokens.primary,
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 6),
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  'Party $party${lineCount == null ? '' : ' · $lineCount line(s)'}',
                                  style: const TextStyle(
                                    fontSize: 13,
                                    color: AppTokens.muted,
                                  ),
                                ),
                              ),
                              if (total != null)
                                Text(
                                  formatInr(total.toString()),
                                  style: const TextStyle(
                                    fontSize: 14,
                                    fontWeight: FontWeight.w700,
                                    color: AppTokens.ink,
                                  ),
                                ),
                            ],
                          ),
                          if (createdAt != null) ...[
                            const SizedBox(height: 4),
                            Text(
                              formatIst(createdAt),
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppTokens.muted,
                              ),
                            ),
                          ],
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
