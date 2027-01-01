import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../action_form_sheet.dart';
import '../api_client.dart';
import '../format.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class AccountingScreen extends ConsumerWidget {
  const AccountingScreen({super.key});

  VyapaarApiClient _client(WidgetRef ref) {
    final c = ref.read(pilotApiClientProvider);
    if (c is VyapaarApiClient) return c;
    throw const PilotApiException(
      code: 'UNSUPPORTED_CLIENT',
      message: 'This client does not support accounting actions.',
    );
  }

  void _msg(BuildContext context, String text) {
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(text)));
    }
  }

  Future<void> _createInvoice(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Create invoice',
      submitLabel: 'Create',
      fields: const [
        ActionField(name: 'partyCode', label: 'Party code', hint: 'D01', uppercase: true),
        ActionField(name: 'invoiceNo', label: 'Invoice no.', hint: 'INV-001', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'qty', label: 'Qty', isDecimal: true),
        ActionField(name: 'rate', label: 'Rate (INR)', isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).createInvoice(
          token: s.token,
          company: s.company,
          body: {
            'partyCode': v['partyCode'],
            'invoiceNo': v['invoiceNo'],
            'lines': [
              {'sku': v['sku'], 'qty': v['qty'], 'rate': v['rate']},
            ],
          },
        );
      },
    );
    if (ok && context.mounted) {
      ref.invalidate(invoicesProvider(scope));
      _msg(context, 'Invoice created');
    }
  }

  Future<void> _linkInvoice(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    String invoiceId,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Link dispatch to invoice',
      submitLabel: 'Link',
      fields: const [
        ActionField(name: 'tripId', label: 'Trip / Dispatch ID'),
        ActionField(name: 'dispatchLineId', label: 'Dispatch line ID'),
        ActionField(name: 'qty', label: 'Linked qty', isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).linkInvoiceToDispatch(
          token: s.token,
          company: s.company,
          invoiceId: invoiceId,
          body: {
            'tripId': v['tripId'],
            'dispatchLineId': v['dispatchLineId'],
            'qty': v['qty'],
          },
        );
      },
    );
    if (ok && context.mounted) {
      ref.invalidate(invoicesProvider(scope));
      ref.invalidate(dispatchesProvider(scope));
      _msg(context, 'Invoice linked to dispatch');
    }
  }

  Future<void> _recordPayment(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Record payment',
      submitLabel: 'Save payment',
      fields: const [
        ActionField(name: 'partyCode', label: 'Party code', hint: 'D01', uppercase: true),
        ActionField(name: 'amount', label: 'Amount (INR)', isDecimal: true),
        ActionField(name: 'mode', label: 'Mode', initialValue: 'BANK', options: ['BANK', 'UPI', 'NEFT', 'CASH', 'CHEQUE']),
        ActionField(name: 'reference', label: 'Reference / UTR', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).recordPayment(
          token: s.token,
          company: s.company,
          body: {
            'partyCode': v['partyCode'],
            'amount': v['amount'],
            'mode': v['mode'],
            if ((v['reference'] ?? '').isNotEmpty) 'reference': v['reference'],
          },
        );
      },
    );
    if (ok && context.mounted) {
      ref.invalidate(paymentsProvider(scope));
      _msg(context, 'Payment recorded');
    }
  }

  Future<void> _allocatePayment(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    Map<String, dynamic> payment,
  ) async {
    final version = payment['version'] is int
        ? payment['version'] as int
        : int.tryParse('${payment['version'] ?? 1}') ?? 1;
    final ok = await showActionFormSheet(
      context: context,
      title: 'Allocate payment',
      subtitle: 'Unapplied: ${formatInr((payment['unappliedAmount'] ?? payment['amount'] ?? '0').toString())}',
      submitLabel: 'Allocate',
      fields: const [
        ActionField(name: 'invoiceId', label: 'Invoice ID'),
        ActionField(name: 'amount', label: 'Amount (INR)', isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).allocatePayment(
          token: s.token,
          company: s.company,
          paymentId: payment['id'].toString(),
          body: {
            'invoiceId': v['invoiceId'],
            'amount': v['amount'],
            'expectedPaymentVersion': version,
          },
        );
      },
    );
    if (ok && context.mounted) {
      ref.invalidate(paymentsProvider(scope));
      ref.invalidate(invoicesProvider(scope));
      _msg(context, 'Payment allocated');
    }
  }

  Future<void> _preparePosting(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Prepare posting job',
      submitLabel: 'Prepare',
      fields: const [
        ActionField(name: 'voucherType', label: 'Voucher type', initialValue: 'SALES', options: ['SALES', 'RECEIPT', 'PURCHASE', 'JOURNAL']),
        ActionField(name: 'partyCode', label: 'Party code', hint: 'D01', uppercase: true),
        ActionField(name: 'amount', label: 'Amount (INR)', isDecimal: true),
        ActionField(name: 'note', label: 'Reference / note', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).preparePostingJob(
          token: s.token,
          company: s.company,
          body: {
            'voucherType': v['voucherType'],
            'partyCode': v['partyCode'],
            'amount': v['amount'],
            'payload': {
              'note': v['note'] ?? '',
            },
          },
        );
      },
    );
    if (ok && context.mounted) {
      ref.invalidate(postingJobsProvider(scope));
      _msg(context, 'Posting job prepared');
    }
  }

  Future<void> _postingAction(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    String action,
    Map<String, dynamic> job,
  ) async {
    final id = job['id'].toString();
    final version = job['version'] is int
        ? job['version'] as int
        : int.tryParse('${job['version'] ?? 1}') ?? 1;
    try {
      if (action == 'approve') {
        await _client(ref).approvePostingJob(
          token: s.token,
          company: s.company,
          jobId: id,
          expectedVersion: version,
        );
      } else if (action == 'submit') {
        await _client(ref).submitPostingJob(
          token: s.token,
          company: s.company,
          jobId: id,
          expectedVersion: version,
        );
      } else {
        await _client(ref).reconcilePostingJob(
          token: s.token,
          company: s.company,
          jobId: id,
        );
      }
      if (context.mounted) {
        ref.invalidate(postingJobsProvider(scope));
        _msg(context, 'Posting job updated ($action)');
      }
    } on PilotApiException catch (err) {
      if (context.mounted) _msg(context, err.message);
    }
  }

  Future<void> _recordDelivery(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    String tripId,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Record delivery',
      subtitle: 'Trip: $tripId',
      submitLabel: 'Save delivery',
      fields: const [
        ActionField(name: 'dispatchLineId', label: 'Dispatch line ID'),
        ActionField(name: 'acceptedQty', label: 'Accepted qty', isDecimal: true, allowZero: true),
        ActionField(name: 'disputedQty', label: 'Disputed qty', initialValue: '0', required: false, isDecimal: true, allowZero: true),
        ActionField(name: 'reason', label: 'Dispute reason', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).recordDelivery(
          token: s.token,
          company: s.company,
          dispatchId: tripId,
          body: {
            'lines': [
              {
                'dispatchLineId': v['dispatchLineId'],
                'acceptedQty': v['acceptedQty'],
                'disputedQty': (v['disputedQty'] ?? '').isEmpty ? '0' : v['disputedQty'],
                if ((v['reason'] ?? '').isNotEmpty) 'reason': v['reason'],
              },
            ],
          },
        );
      },
    );
    if (ok && context.mounted) {
      ref.invalidate(dispatchesProvider(scope));
      _msg(context, 'Delivery recorded');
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

    return DefaultTabController(
      length: 4,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Accounting'),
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
          bottom: const PreferredSize(
            preferredSize: Size.fromHeight(48),
            child: DecoratedBox(
              decoration: BoxDecoration(
                color: Colors.white,
                border: Border(
                  top: BorderSide(color: AppTokens.cardBorder),
                  bottom: BorderSide(color: AppTokens.cardBorder),
                ),
              ),
              child: TabBar(
                isScrollable: true,
                tabAlignment: TabAlignment.start,
                indicatorColor: AppTokens.primaryEmerald,
                indicatorWeight: 3,
                labelColor: AppTokens.primaryEmerald,
                unselectedLabelColor: AppTokens.muted,
                labelStyle: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w700,
                ),
                unselectedLabelStyle: TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w500,
                ),
                tabs: [
                  Tab(text: 'Invoices'),
                  Tab(text: 'Payments'),
                  Tab(text: 'Posting jobs'),
                  Tab(text: 'Dispatches'),
                ],
              ),
            ),
          ),
        ),
        body: SafeArea(
          child: TabBarView(
            children: [
              _FinanceListTab(
                asyncValue: ref.watch(invoicesProvider(scope)),
                listKeys: const ['items', 'invoices'],
                heroLabel: 'Sales Invoices',
                heroBadge: 'Register',
                emptyLabel: 'No invoices found',
                fallbackTitle: 'Could not load invoices',
                onRetry: () => ref.invalidate(invoicesProvider(scope)),
                headerAction: FilledButton.icon(
                  onPressed: () => _createInvoice(context, ref, session, scope),
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('New invoice'),
                ),
                itemBuilder: (item) {
                  final id = (item['id'] ?? '').toString();
                  final refNo = (item['invoiceNo'] ?? item['number'] ?? id).toString();
                  final party = (item['partyCode'] ?? item['party'] ?? '—').toString();
                  final status = (item['status'] ?? '—').toString();
                  final total = item['totalAmount'] ?? item['total'] ?? item['amount'];
                  final sLower = status.toLowerCase();
                  final isOk = sLower == 'paid' || sLower == 'posted';
                  final isBad = sLower == 'cancelled' || sLower == 'void';
                  return _ActionCard(
                    title: refNo,
                    subtitle: 'Party $party · $status',
                    badge: PillBadge(
                      label: status,
                      color: isOk
                          ? AppTokens.success
                          : isBad
                              ? AppTokens.error
                              : AppTokens.onSoftMint,
                      backgroundColor: isOk
                          ? AppTokens.successTint
                          : isBad
                              ? AppTokens.errorTint
                              : AppTokens.softMint,
                    ),
                    trailing: total == null ? null : formatInr(total.toString()),
                    actions: [
                      OutlinedButton.icon(
                        onPressed: () => _linkInvoice(context, ref, session, scope, id),
                        icon: const Icon(Icons.link_rounded, size: 16),
                        label: const Text('Link dispatch'),
                      ),
                    ],
                  );
                },
              ),
              _FinanceListTab(
                asyncValue: ref.watch(paymentsProvider(scope)),
                listKeys: const ['items', 'payments'],
                heroLabel: 'Receipts & Payments',
                heroBadge: 'Allocation',
                emptyLabel: 'No payments found',
                fallbackTitle: 'Could not load payments',
                onRetry: () => ref.invalidate(paymentsProvider(scope)),
                headerAction: FilledButton.icon(
                  onPressed: () => _recordPayment(context, ref, session, scope),
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('Record payment'),
                ),
                itemBuilder: (item) {
                  final refNo = (item['reference'] ?? item['id'] ?? '—').toString();
                  final party = (item['partyCode'] ?? item['party'] ?? '—').toString();
                  final mode = (item['mode'] ?? item['method'] ?? '').toString();
                  final amount = item['amount'];
                  final unapplied = item['unappliedAmount']?.toString();
                  return _ActionCard(
                    title: refNo,
                    subtitle: [
                      'Party $party',
                      if (mode.isNotEmpty) mode,
                      if (unapplied != null) 'Unapplied: ${formatInr(unapplied)}',
                    ].join(' · '),
                    badge: mode.isEmpty
                        ? null
                        : PillBadge(
                            label: mode,
                            color: AppTokens.info,
                            backgroundColor: AppTokens.infoTint,
                          ),
                    trailing: amount == null ? null : formatInr(amount.toString()),
                    actions: [
                      OutlinedButton.icon(
                        onPressed: () => _allocatePayment(context, ref, session, scope, item),
                        icon: const Icon(Icons.call_split_rounded, size: 16),
                        label: const Text('Allocate'),
                      ),
                    ],
                  );
                },
              ),
              _FinanceListTab(
                asyncValue: ref.watch(postingJobsProvider(scope)),
                listKeys: const ['items', 'postingJobs', 'jobs'],
                heroLabel: 'Posting Queue',
                heroBadge: 'Maker-Checker',
                emptyLabel: 'No posting jobs found',
                fallbackTitle: 'Could not load posting jobs',
                onRetry: () => ref.invalidate(postingJobsProvider(scope)),
                headerAction: FilledButton.icon(
                  onPressed: () => _preparePosting(context, ref, session, scope),
                  icon: const Icon(Icons.add_rounded, size: 18),
                  label: const Text('Prepare job'),
                ),
                itemBuilder: (item) {
                  final id = (item['id'] ?? '—').toString();
                  final state = (item['state'] ?? item['status'] ?? '—').toString().toLowerCase();
                  final voucherType = (item['voucherType'] ?? item['type'] ?? '').toString();
                  final amount = item['amount'];
                  final isConfirmed = state == 'confirmed';
                  final isWarn = state == 'unknown' || state == 'submitted';
                  final isErr = state == 'rejected' || state == 'conflict';
                  return _ActionCard(
                    title: id,
                    subtitle: voucherType.isEmpty ? state : '$voucherType · $state',
                    badge: PillBadge(
                      label: state,
                      color: isConfirmed
                          ? AppTokens.success
                          : isErr
                              ? AppTokens.error
                              : isWarn
                                  ? AppTokens.warning
                                  : AppTokens.onSoftMint,
                      backgroundColor: isConfirmed
                          ? AppTokens.successTint
                          : isErr
                              ? AppTokens.errorTint
                              : isWarn
                                  ? AppTokens.warningTint
                                  : AppTokens.softMint,
                    ),
                    trailing: amount == null ? null : formatInr(amount.toString()),
                    actions: [
                      if (state == 'prepared')
                        FilledButton(
                          onPressed: () => _postingAction(context, ref, session, scope, 'approve', item),
                          child: const Text('Approve'),
                        ),
                      if (state == 'reviewed')
                        OutlinedButton(
                          onPressed: () => _postingAction(context, ref, session, scope, 'submit', item),
                          child: const Text('Submit'),
                        ),
                      if (state == 'unknown' || state == 'submitted')
                        OutlinedButton(
                          onPressed: () => _postingAction(context, ref, session, scope, 'reconcile', item),
                          child: const Text('Reconcile'),
                        ),
                    ],
                  );
                },
              ),
              _FinanceListTab(
                asyncValue: ref.watch(dispatchesProvider(scope)),
                listKeys: const ['items', 'trips', 'dispatches'],
                heroLabel: 'Verified Dispatches',
                heroBadge: 'Weighbridge',
                emptyLabel: 'No dispatches found',
                fallbackTitle: 'Could not load dispatches',
                onRetry: () => ref.invalidate(dispatchesProvider(scope)),
                headerAction: FilledButton.icon(
                  onPressed: () => context.push('/yard'),
                  icon: const Icon(Icons.local_shipping_outlined, size: 18),
                  label: const Text('New dispatch'),
                ),
                itemBuilder: (item) {
                  final id = (item['id'] ?? '—').toString();
                  final vehicle = (item['vehicleNo'] ?? item['vehicle'] ?? '—').toString();
                  final status = (item['status'] ?? '—').toString();
                  return _ActionCard(
                    title: vehicle,
                    subtitle: '$id · $status',
                    badge: PillBadge(
                      label: status,
                      color: AppTokens.success,
                      backgroundColor: AppTokens.successTint,
                    ),
                    actions: [
                      OutlinedButton.icon(
                        onPressed: () => _recordDelivery(context, ref, session, scope, id),
                        icon: const Icon(Icons.check_circle_outline_rounded, size: 16),
                        label: const Text('Record delivery'),
                      ),
                    ],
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
    required this.heroLabel,
    required this.heroBadge,
    required this.emptyLabel,
    required this.fallbackTitle,
    required this.onRetry,
    required this.itemBuilder,
    this.headerAction,
  });

  final AsyncValue<Map<String, dynamic>> asyncValue;
  final List<String> listKeys;
  final String heroLabel;
  final String heroBadge;
  final String emptyLabel;
  final String fallbackTitle;
  final VoidCallback onRetry;
  final Widget Function(Map<String, dynamic> item) itemBuilder;
  final Widget? headerAction;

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

        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 24),
          children: [
            HeroMetricCard(
              label: heroLabel,
              value: '${items.length} ${items.length == 1 ? 'Record' : 'Records'}',
              valueColor: Colors.white,
              badge: PillBadge(
                label: heroBadge,
                color: AppTokens.onAccentLime,
                backgroundColor: AppTokens.accentLime,
              ),
            ),
            if (headerAction != null) ...[
              const SizedBox(height: 12),
              SizedBox(
                width: double.infinity,
                child: headerAction!,
              ),
            ],
            const SizedBox(height: 14),
            if (items.isEmpty)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Text(
                    emptyLabel,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: AppTokens.muted, fontSize: 14.5),
                  ),
                ),
              )
            else
              for (final item in items) ...[
                itemBuilder(item),
                const SizedBox(height: 10),
              ],
          ],
        );
      },
    );
  }
}

class _ActionCard extends StatelessWidget {
  const _ActionCard({
    required this.title,
    required this.subtitle,
    this.badge,
    this.trailing,
    this.actions = const [],
  });

  final String title;
  final String subtitle;
  final Widget? badge;
  final String? trailing;
  final List<Widget> actions;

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
                Expanded(
                  child: Text(
                    title,
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                      fontFamily: 'monospace',
                      color: AppTokens.ink,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (trailing != null) ...[
                  const SizedBox(width: 8),
                  Text(
                    trailing!,
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 15.5,
                      color: AppTokens.ink,
                      fontFeatures: AppTokens.tabular,
                    ),
                  ),
                ],
              ],
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                Expanded(
                  child: Text(
                    subtitle,
                    style: const TextStyle(color: AppTokens.muted, fontSize: 12.5),
                  ),
                ),
                if (badge != null) ...[
                  const SizedBox(width: 8),
                  badge!,
                ],
              ],
            ),
            if (actions.isNotEmpty) ...[
              const SizedBox(height: 12),
              Wrap(spacing: 8, runSpacing: 6, children: actions),
            ],
          ],
        ),
      ),
    );
  }
}
