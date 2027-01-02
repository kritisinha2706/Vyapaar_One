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
  String _selectedYard = 'ALL';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  List<StockPosition> _filter(List<StockPosition> items) {
    final q = _query.trim().toLowerCase();
    return items.where((item) {
      if (_selectedYard != 'ALL' && item.yard != _selectedYard) return false;
      if (q.isEmpty) return true;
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

    return Scaffold(
      appBar: AppBar(
        title: const Text('Stock'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 16),
            child: PillBadge(
              label: session.company,
              color: AppTokens.onSoftMint,
              backgroundColor: AppTokens.softMint,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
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
                  final yards = <String>{
                    for (final item in data.items) item.yard,
                  }.toList()
                    ..sort();

                  final filtered = _filter(data.items);

                  // Unit-separated totals (never combine incompatible units).
                  final unitTotals = <String, double>{};
                  for (final item in filtered) {
                    final qty = double.tryParse(item.quantity.trim());
                    if (qty != null) {
                      unitTotals[item.unit] = (unitTotals[item.unit] ?? 0) + qty;
                    }
                  }

                  return ListView(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 20),
                    children: [
                      // Yard filter chips (S01)
                      if (yards.isNotEmpty) ...[
                        SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: Row(
                            children: [
                              Padding(
                                padding: const EdgeInsets.only(right: 8),
                                child: ChoiceChip(
                                  label: Text('All (${data.items.length})'),
                                  selected: _selectedYard == 'ALL',
                                  onSelected: (_) =>
                                      setState(() => _selectedYard = 'ALL'),
                                  selectedColor: AppTokens.primaryEmerald,
                                  labelStyle: TextStyle(
                                    color: _selectedYard == 'ALL'
                                        ? Colors.white
                                        : AppTokens.ink,
                                    fontWeight: FontWeight.w600,
                                  ),
                                ),
                              ),
                              for (final y in yards)
                                Padding(
                                  padding: const EdgeInsets.only(right: 8),
                                  child: ChoiceChip(
                                    label: Text('Yard $y'),
                                    selected: _selectedYard == y,
                                    onSelected: (_) =>
                                        setState(() => _selectedYard = y),
                                    selectedColor: AppTokens.primaryEmerald,
                                    labelStyle: TextStyle(
                                      color: _selectedYard == y
                                          ? Colors.white
                                          : AppTokens.ink,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 12),
                      ],

                      // Unit-separated Bento summary cards (S01)
                      if (unitTotals.isNotEmpty) ...[
                        Wrap(
                          spacing: 10,
                          runSpacing: 10,
                          children: unitTotals.entries.take(2).map((entry) {
                            final formatted = entry.value % 1 == 0
                                ? entry.value.toInt().toString()
                                : entry.value.toStringAsFixed(2);
                            return SizedBox(
                              width: (MediaQuery.of(context).size.width - 42) / 2,
                              child: Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Available (${entry.key})',
                                        style: const TextStyle(
                                          fontSize: 12,
                                          fontWeight: FontWeight.w500,
                                          color: AppTokens.muted,
                                        ),
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        '$formatted ${entry.key}',
                                        style: const TextStyle(
                                          fontSize: 18,
                                          fontWeight: FontWeight.w800,
                                          color: AppTokens.ink,
                                          fontFeatures: AppTokens.tabular,
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            );
                          }).toList(),
                        ),
                        const SizedBox(height: 12),
                      ],

                      Text(
                        '${data.meta.company} · Cutoff ${formatIst(data.meta.cutoff)}',
                        style: const TextStyle(
                          fontSize: 12,
                          color: AppTokens.muted,
                        ),
                      ),
                      const SizedBox(height: 10),

                      if (filtered.isEmpty)
                        Card(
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
                        )
                      else
                        for (final item in filtered) ...[
                          Card(
                            child: InkWell(
                              borderRadius:
                                  BorderRadius.circular(AppTokens.cardRadius),
                              onTap: () => context.go(
                                '/stock/${Uri.encodeComponent(item.yard)}/${Uri.encodeComponent(item.sku)}',
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Row(
                                            children: [
                                              Flexible(
                                                child: Text(
                                                  item.label,
                                                  style: const TextStyle(
                                                    fontSize: 15,
                                                    fontWeight: FontWeight.w700,
                                                    color: AppTokens.ink,
                                                  ),
                                                  overflow:
                                                      TextOverflow.ellipsis,
                                                ),
                                              ),
                                              const SizedBox(width: 8),
                                              const PillBadge(
                                                label: 'Tally stock',
                                                color: AppTokens.success,
                                                backgroundColor:
                                                    AppTokens.successTint,
                                              ),
                                            ],
                                          ),
                                          const SizedBox(height: 5),
                                          Text(
                                            'Yard ${item.yard} · ${item.sku} · Tally stock',
                                            style: const TextStyle(
                                              fontSize: 12,
                                              fontFamily: 'monospace',
                                              color: AppTokens.muted,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.end,
                                      children: [
                                        Text(
                                          '${item.quantity} ${item.unit}',
                                          style: const TextStyle(
                                            fontSize: 16,
                                            fontWeight: FontWeight.w800,
                                            color: AppTokens.ink,
                                            fontFeatures: AppTokens.tabular,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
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
                                      size: 20,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                          const SizedBox(height: 10),
                        ],
                    ],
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
                HeroMetricCard(
                  label: 'Tally stock',
                  value: '${item.quantity} ${item.unit}',
                  valueColor: AppTokens.accentLime,
                  badge: const PillBadge(
                    label: 'Read-only',
                    color: AppTokens.onAccentLime,
                    backgroundColor: AppTokens.accentLime,
                  ),
                  subtitle: item.label,
                  footerLabel: 'Yard / SKU',
                  footerValue: 'Yard ${item.yard} · ${item.sku}',
                ),
                const SizedBox(height: 14),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(18),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          item.label,
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'SKU ${item.sku} · Yard ${item.yard}',
                          style: const TextStyle(
                            color: AppTokens.muted,
                            fontFamily: 'monospace',
                            fontSize: 13,
                          ),
                        ),
                        const Divider(height: 24),
                        Text(
                          'Cutoff: ${formatIst(data.meta.cutoff)}',
                          style: const TextStyle(
                            fontSize: 13,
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
