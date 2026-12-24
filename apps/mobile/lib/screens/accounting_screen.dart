import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../format.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class AccountingScreen extends ConsumerWidget {
  const AccountingScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );

    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Accounting'),
          bottom: const TabBar(
            tabs: [
              Tab(text: 'Invoices'),
              Tab(text: 'Payments'),
              Tab(text: 'Posting jobs'),
            ],
          ),
        ),
        body: SafeArea(
          child: TabBarView(
            children: [
              _FinanceListTab(
                asyncValue: ref.watch(invoicesProvider(scope)),
                listKeys: const ['items', 'invoices'],
                emptyLabel: 'No invoices found',
                fallbackTitle: 'Could not load invoices',
                onRetry: () => ref.invalidate(invoicesProvider(scope)),
                itemBuilder: (item) {
                  final refNo = (item['invoiceNo'] ?? item['number'] ?? item['id'] ?? '—').toString();
                  final party = (item['partyCode'] ?? item['party'] ?? '—').toString();
                  final status = (item['status'] ?? '—').toString();
                  final total = item['totalAmount'] ?? item['total'] ?? item['amount'];
                  return _SummaryTile(
                    title: refNo,
                    subtitle: 'Party $party · $status',
                    trailing: total == null ? null : formatInr(total.toString()),
                  );
                },
              ),
              _FinanceListTab(
                asyncValue: ref.watch(paymentsProvider(scope)),
                listKeys: const ['items', 'payments'],
                emptyLabel: 'No payments found',
                fallbackTitle: 'Could not load payments',
                onRetry: () => ref.invalidate(paymentsProvider(scope)),
                itemBuilder: (item) {
                  final refNo = (item['reference'] ?? item['id'] ?? '—').toString();
                  final party = (item['partyCode'] ?? item['party'] ?? '—').toString();
                  final mode = (item['mode'] ?? item['method'] ?? '').toString();
                  final amount = item['amount'];
                  return _SummaryTile(
                    title: refNo,
                    subtitle: mode.isEmpty ? 'Party $party' : 'Party $party · $mode',
                    trailing: amount == null ? null : formatInr(amount.toString()),
                  );
                },
              ),
              _FinanceListTab(
                asyncValue: ref.watch(postingJobsProvider(scope)),
                listKeys: const ['items', 'postingJobs', 'jobs'],
                emptyLabel: 'No posting jobs found',
                fallbackTitle: 'Could not load posting jobs',
                onRetry: () => ref.invalidate(postingJobsProvider(scope)),
                itemBuilder: (item) {
                  final id = (item['id'] ?? '—').toString();
                  final state = (item['state'] ?? item['status'] ?? '—').toString();
                  final voucherType = (item['voucherType'] ?? item['type'] ?? '').toString();
                  return _SummaryTile(
                    title: id,
                    subtitle: voucherType.isEmpty ? state : '$voucherType · $state',
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _FinanceListTab extends StatelessWidget {
  const _FinanceListTab({
    required this.asyncValue,
    required this.listKeys,
    required this.emptyLabel,
    required this.fallbackTitle,
    required this.onRetry,
    required this.itemBuilder,
  });

  final AsyncValue<Map<String, dynamic>> asyncValue;
  final List<String> listKeys;
  final String emptyLabel;
  final String fallbackTitle;
  final VoidCallback onRetry;
  final Widget Function(Map<String, dynamic> item) itemBuilder;

  @override
  Widget build(BuildContext context) {
    return asyncValue.when(
      skipLoadingOnReload: false,
      skipLoadingOnRefresh: false,
      loading: () => const Center(child: CircularProgressIndicator()),
      error: (error, _) => ApiErrorView(
        error: error,
        fallbackTitle: fallbackTitle,
        onRetry: onRetry,
      ),
      data: (data) {
        Object? raw;
        for (final key in listKeys) {
          if (data[key] is List) {
            raw = data[key];
            break;
          }
        }
        final items = raw is List
            ? raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
            : const <Map<String, dynamic>>[];

        if (items.isEmpty) {
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Text(
                emptyLabel,
                style: const TextStyle(color: AppTokens.muted, fontSize: 15),
              ),
            ),
          );
        }

        return ListView.separated(
          padding: const EdgeInsets.all(16),
          itemCount: items.length,
          separatorBuilder: (_, _) => const SizedBox(height: 10),
          itemBuilder: (context, index) => itemBuilder(items[index]),
        );
      },
    );
  }
}

class _SummaryTile extends StatelessWidget {
  const _SummaryTile({
    required this.title,
    required this.subtitle,
    this.trailing,
  });

  final String title;
  final String subtitle;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: ListTile(
        title: Text(
          title,
          style: const TextStyle(
            fontWeight: FontWeight.w700,
            color: AppTokens.ink,
          ),
        ),
        subtitle: Text(
          subtitle,
          style: const TextStyle(color: AppTokens.muted, fontSize: 13),
        ),
        trailing: trailing == null
            ? null
            : Text(
                trailing!,
                style: const TextStyle(
                  fontWeight: FontWeight.w700,
                  color: AppTokens.ink,
                ),
              ),
      ),
    );
  }
}
