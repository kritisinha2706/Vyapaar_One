import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../format.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class PartiesScreen extends ConsumerStatefulWidget {
  const PartiesScreen({super.key});

  @override
  ConsumerState<PartiesScreen> createState() => _PartiesScreenState();
}

class _PartiesScreenState extends ConsumerState<PartiesScreen> {
  static const String _defaultParty = 'D01';
  late final TextEditingController _partyController;
  String _partyCode = _defaultParty;
  AgingFilter _selectedFilter = AgingFilter.all;

  @override
  void initState() {
    super.initState();
    _partyController = TextEditingController(text: _defaultParty);
  }

  @override
  void dispose() {
    _partyController.dispose();
    super.dispose();
  }

  void _applyPartyCode() {
    final next = _partyController.text.trim();
    if (next.isEmpty || next == _partyCode) return;
    setState(() => _partyCode = next);
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
      party: _partyCode,
    );
    final billsAsync = ref.watch(openBillsProvider(scope));
    final meta = billsAsync.asData?.value.meta;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Party open bills'),
      ),
      body: SafeArea(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              color: Colors.white,
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(
                        Icons.person_outline_rounded,
                        color: AppTokens.primary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Party $_partyCode · ${session.company}',
                          style: Theme.of(context).textTheme.titleMedium,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          key: const Key('party-code-input'),
                          controller: _partyController,
                          textInputAction: TextInputAction.search,
                          onSubmitted: (_) => _applyPartyCode(),
                          decoration: const InputDecoration(
                            labelText: 'Party code',
                            hintText: 'e.g. D01',
                            isDense: true,
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton.tonal(
                        key: const Key('party-code-apply'),
                        onPressed: _applyPartyCode,
                        child: const Text('Load'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    meta == null
                        ? 'Cutoff pending'
                        : 'Cutoff: ${formatIst(meta.cutoff)}',
                    style: const TextStyle(fontSize: 12, color: AppTokens.muted),
                  ),
                  const SizedBox(height: 12),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: AgingFilter.values.map((filter) {
                        final selected = filter == _selectedFilter;
                        return Padding(
                          padding: const EdgeInsets.only(right: 8),
                          child: ChoiceChip(
                            label: Text(filter.label),
                            selected: selected,
                            showCheckmark: true,
                            selectedColor: AppTokens.primaryEmerald,
                            labelStyle: TextStyle(
                              color: selected ? Colors.white : AppTokens.ink,
                              fontWeight: FontWeight.w600,
                            ),
                            onSelected: (_) =>
                                setState(() => _selectedFilter = filter),
                          ),
                        );
                      }).toList(),
                    ),
                  ),
                ],
              ),
            ),
            const Divider(height: 1),
            Expanded(
              child: billsAsync.when(
                skipLoadingOnReload: false,
                skipLoadingOnRefresh: false,
                loading: () => const Center(child: CircularProgressIndicator()),
                error: (error, _) => ApiErrorView(
                  error: error,
                  fallbackTitle: 'Could not load bills',
                  onRetry: () => ref.invalidate(openBillsProvider(scope)),
                ),
                data: (data) {
                  final filtered = data.items.where((bill) {
                    if (_selectedFilter == AgingFilter.all) return true;
                    return billAgingBucket(bill, data.meta.date) ==
                        _selectedFilter;
                  }).toList();

                  if (filtered.isEmpty) {
                    return const Center(
                      child: Padding(
                        padding: EdgeInsets.all(24),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              Icons.check_circle_outline_rounded,
                              size: 40,
                              color: AppTokens.success,
                            ),
                            SizedBox(height: 10),
                            Text(
                              'No open bills',
                              style: TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w600,
                                color: AppTokens.ink,
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }

                  return ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: filtered.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 10),
                    itemBuilder: (context, index) {
                      final bill = filtered[index];
                      return _BillCard(
                        bill: bill,
                        snapshotDate: data.meta.date,
                        onTap: () => _showBillSheet(
                          context,
                          bill: bill,
                          snapshotDate: data.meta.date,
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

  void _showBillSheet(
    BuildContext context, {
    required Bill bill,
    required String snapshotDate,
  }) {
    final (label, color, icon) = _billStatus(bill, snapshotDate);
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Icon(icon, color: color),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      bill.reference,
                      style: Theme.of(context).textTheme.headlineSmall,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 4),
              Text(
                label,
                style: TextStyle(color: color, fontWeight: FontWeight.w600),
              ),
              const Divider(height: 24),
              _DetailRow(label: 'Party', value: bill.party),
              _DetailRow(label: 'Issued', value: formatDate(bill.issued)),
              _DetailRow(
                label: 'Due date',
                value: bill.due == null ? 'Unknown' : formatDate(bill.due!),
              ),
              _DetailRow(
                label: 'Open balance',
                value: formatInr(bill.open),
                boldValue: true,
              ),
              const SizedBox(height: 8),
              const Text(
                'Open balance is shown from the published snapshot and may differ from the original invoice value.',
                style: TextStyle(fontSize: 12, color: AppTokens.muted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

(String, Color, IconData) _billStatus(Bill bill, String snapshotDate) {
  final overdue = daysOverdue(bill, snapshotDate);
  if (overdue == null) {
    return ('Unknown due date', AppTokens.warning, Icons.help_outline_rounded);
  }
  if (overdue == 0) {
    return ('Due today', AppTokens.success, Icons.today_rounded);
  }
  if (overdue < 0) {
    return (
      'Due in ${-overdue}d',
      AppTokens.success,
      Icons.event_available_rounded,
    );
  }
  return (
    'Overdue ${overdue}d',
    AppTokens.error,
    Icons.warning_amber_rounded,
  );
}

class _BillCard extends StatelessWidget {
  const _BillCard({
    required this.bill,
    required this.snapshotDate,
    required this.onTap,
  });

  final Bill bill;
  final String snapshotDate;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final (statusLabel, statusColor, statusIcon) =
        _billStatus(bill, snapshotDate);

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      bill.reference,
                      style: const TextStyle(
                        fontWeight: FontWeight.w700,
                        fontSize: 15,
                        color: AppTokens.ink,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(statusIcon, size: 15, color: statusColor),
                        const SizedBox(width: 4),
                        Flexible(
                          child: Text(
                            statusLabel,
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: statusColor,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      bill.due == null
                          ? 'Issued ${formatDate(bill.issued)}'
                          : 'Due ${formatDate(bill.due!)}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppTokens.muted,
                      ),
                    ),
                  ],
                ),
              ),
              Text(
                formatInr(bill.open),
                style: const TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w700,
                  color: AppTokens.ink,
                ),
              ),
              const SizedBox(width: 4),
              const Icon(Icons.chevron_right_rounded, color: AppTokens.muted),
            ],
          ),
        ),
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  const _DetailRow({
    required this.label,
    required this.value,
    this.boldValue = false,
  });

  final String label;
  final String value;
  final bool boldValue;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(label, style: const TextStyle(color: AppTokens.muted)),
          Text(
            value,
            style: TextStyle(
              color: AppTokens.ink,
              fontWeight: boldValue ? FontWeight.w700 : FontWeight.w600,
              fontSize: boldValue ? 16 : 14,
            ),
          ),
        ],
      ),
    );
  }
}
