import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../format.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class StockListScreen extends ConsumerStatefulWidget {
  const StockListScreen({super.key});

  @override
  ConsumerState<StockListScreen> createState() => _StockListScreenState();
}

class _StockListScreenState extends ConsumerState<StockListScreen> {
  final _searchController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<StockPosition> _filter(List<StockPosition> items) {
    final q = _query.trim().toLowerCase();
    if (q.isEmpty) return items;
    return items.where((item) {
      return item.yard.toLowerCase().contains(q) ||
          item.sku.toLowerCase().contains(q) ||
          item.label.toLowerCase().contains(q);
    }).toList();
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
      yard: '',
      sku: '',
    );
    final stockAsync = ref.watch(stockProvider(scope));
    final meta = stockAsync.asData?.value.meta;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Stock'),
        actions: [
          if (meta?.fixture == true)
            const Padding(
              padding: EdgeInsets.only(right: 16),
              child: Center(child: DemoDataBadge()),
            ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
              child: TextField(
                controller: _searchController,
                onChanged: (value) => setState(() => _query = value),
                decoration: InputDecoration(
                  hintText: 'Filter by yard, SKU or material',
                  prefixIcon: const Icon(Icons.search_rounded),
                  suffixIcon: _query.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'Clear search',
                          icon: const Icon(Icons.clear_rounded),
                          onPressed: () {
                            _searchController.clear();
                            setState(() => _query = '');
                          },
                        ),
                ),
              ),
            ),
            Expanded(
              child: stockAsync.when(
                skipLoadingOnReload: false,
                skipLoadingOnRefresh: false,
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (error, _) => ApiErrorView(
                  error: error,
                  fallbackTitle: 'Could not load stock',
                  onRetry: () => ref.invalidate(stockProvider(scope)),
                ),
                data: (data) {
                  final filtered = _filter(data.items);
                  if (filtered.isEmpty) {
                    return Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          _query.trim().isEmpty
                              ? 'No stock positions available'
                              : 'No stock matches "$_query"',
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: AppTokens.muted),
                        ),
                      ),
                    );
                  }

                  return ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
                    itemCount: filtered.length + 1,
                    separatorBuilder: (_, _) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      if (index == 0) {
                        return Text(
                          '${data.meta.company} · Cutoff ${formatIst(data.meta.cutoff)}',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTokens.muted,
                          ),
                        );
                      }
                      final item = filtered[index - 1];
                      return Card(
                        child: InkWell(
                          borderRadius: BorderRadius.circular(12),
                          onTap: () => context.go(
                            '/stock/${Uri.encodeComponent(item.yard)}/${Uri.encodeComponent(item.sku)}',
                          ),
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Row(
                              children: [
                                Container(
                                  width: 44,
                                  height: 44,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: const Color(0xFFEBF2FC),
                                    borderRadius: BorderRadius.circular(10),
                                  ),
                                  child: Text(
                                    item.yard,
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      color: AppTokens.primary,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        item.label,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                          color: AppTokens.ink,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        'Yard ${item.yard} · ${item.sku} · Tally stock',
                                        style: const TextStyle(
                                          fontSize: 12,
                                          color: AppTokens.muted,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    Text(
                                      '${item.quantity} ${item.unit}',
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                        color: AppTokens.ink,
                                      ),
                                    ),
                                    const Text(
                                      'Tally stock',
                                      style: TextStyle(
                                        fontSize: 11,
                                        color: AppTokens.muted,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(width: 4),
                                const Icon(
                                  Icons.chevron_right_rounded,
                                  color: AppTokens.muted,
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class StockDetailScreen extends ConsumerWidget {
  const StockDetailScreen({
    super.key,
    required this.yard,
    required this.sku,
  });

  final String yard;
  final String sku;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
      yard: yard,
      sku: sku,
    );
    final stockAsync = ref.watch(stockProvider(scope));

    return Scaffold(
      appBar: AppBar(
        title: Text('$sku · Yard $yard'),
      ),
      body: SafeArea(
        child: stockAsync.when(
          loading: () => const Center(child: CircularProgressIndicator()),
          error: (error, _) => ApiErrorView(
            error: error,
            fallbackTitle: 'Could not load stock detail',
            onRetry: () => ref.invalidate(stockProvider(scope)),
          ),
          data: (data) {
            final item = data.items.firstOrNull;
            if (item == null) {
              return Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    'No stock position found for Yard $yard · $sku.',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: AppTokens.muted),
                  ),
                ),
              );
            }

            return ListView(
              padding: const EdgeInsets.all(16),
              children: [
                if (data.meta.fixture) ...[
                  const Align(
                    alignment: Alignment.centerLeft,
                    child: DemoDataBadge(),
                  ),
                  const SizedBox(height: 12),
                ],
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.label,
                          style: Theme.of(context).textTheme.headlineSmall,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'SKU ${item.sku} · Yard ${item.yard}',
                          style: const TextStyle(color: AppTokens.muted),
                        ),
                        const Divider(height: 24),
                        const Text(
                          'Tally stock',
                          style: TextStyle(
                            fontWeight: FontWeight.w600,
                            color: AppTokens.primary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          '${item.quantity} ${item.unit}',
                          style: const TextStyle(
                            fontSize: 32,
                            fontWeight: FontWeight.w700,
                            color: AppTokens.ink,
                          ),
                        ),
                        const SizedBox(height: 12),
                        Text(
                          'Cutoff: ${formatIst(data.meta.cutoff)}',
                          style: const TextStyle(
                            fontSize: 13,
                            color: AppTokens.muted,
                          ),
                        ),
                        const SizedBox(height: 6),
                        const Text(
                          'Source: Tally stock (pilot visibility only). Physical/reserved breakdown appears after cutover.',
                          style: TextStyle(
                            fontSize: 12,
                            color: AppTokens.muted,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            );
          },
        ),
      ),
    );
  }
}
