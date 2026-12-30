import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../action_form_sheet.dart';
import '../api_client.dart';
import '../format.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

const Set<String> _orderWriteRoles = {'OWNER', 'ACCOUNTANT', 'SALES'};
const Set<String> _orderApproveRoles = {'OWNER', 'ACCOUNTANT'};

class OrdersScreen extends ConsumerWidget {
  const OrdersScreen({super.key});

  VyapaarApiClient _client(WidgetRef ref) {
    final c = ref.read(pilotApiClientProvider);
    if (c is VyapaarApiClient) return c;
    throw const PilotApiException(
      code: 'UNSUPPORTED_CLIENT',
      message: 'This client does not support order actions.',
    );
  }

  void _refresh(BuildContext context, WidgetRef ref, ScopeKey scope, String msg) {
    ref.invalidate(ordersProvider(scope));
    ref.invalidate(inventoryBalancesProvider(scope));
    if (context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(msg)));
    }
  }

  Future<void> _createOrder(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'New sales order',
      subtitle: 'Company: ${s.company}',
      submitLabel: 'Create draft',
      fields: const [
        ActionField(name: 'partyCode', label: 'Party code', hint: 'D01', uppercase: true),
        ActionField(name: 'godown', label: 'Godown', initialValue: 'A', uppercase: true),
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'qty', label: 'Quantity', hint: '10', isDecimal: true),
      ],
      onSubmit: (v) async {
        await _client(ref).createOrder(
          token: s.token,
          company: s.company,
          body: {
            'partyCode': v['partyCode'],
            'godown': v['godown'],
            'lines': [
              {'sku': v['sku'], 'qty': v['qty']},
            ],
          },
        );
      },
    );
    if (ok && context.mounted) _refresh(context, ref, scope, 'Order draft created');
  }

  Future<void> _setPrice(BuildContext context, WidgetRef ref, SessionState s) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Set SKU price',
      subtitle: 'Owner only',
      submitLabel: 'Save price',
      fields: const [
        ActionField(name: 'sku', label: 'SKU', hint: 'T12', uppercase: true),
        ActionField(name: 'rate', label: 'Rate (INR)', hint: '55.00', isDecimal: true),
        ActionField(name: 'unit', label: 'Unit', initialValue: 'kg'),
      ],
      onSubmit: (v) async {
        await _client(ref).setPrice(
          token: s.token,
          company: s.company,
          body: {'sku': v['sku'], 'rate': v['rate'], 'unit': v['unit']},
        );
      },
    );
    if (ok && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Price updated')),
      );
    }
  }

  Future<void> _setTerms(BuildContext context, WidgetRef ref, SessionState s) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Set dealer credit limit',
      subtitle: 'Owner only',
      submitLabel: 'Save limit',
      fields: const [
        ActionField(name: 'partyCode', label: 'Party code', hint: 'D01', uppercase: true),
        ActionField(name: 'creditLimit', label: 'Credit limit (INR)', hint: '500000.00', isDecimal: true, allowZero: true),
      ],
      onSubmit: (v) async {
        await _client(ref).setDealerTerms(
          token: s.token,
          company: s.company,
          body: {'partyCode': v['partyCode'], 'creditLimit': v['creditLimit']},
        );
      },
    );
    if (ok && context.mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Credit limit updated')),
      );
    }
  }

  Future<void> _submitOrder(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    String id,
    int version,
  ) async {
    try {
      await _client(ref).submitOrder(
        token: s.token,
        company: s.company,
        orderId: id,
        expectedVersion: version,
      );
      if (context.mounted) _refresh(context, ref, scope, 'Order submitted');
    } on PilotApiException catch (err) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(err.message)));
      }
    }
  }

  Future<void> _approveOrder(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    String id,
    int version,
  ) async {
    final isOwner = s.role == 'OWNER';
    final ok = await showActionFormSheet(
      context: context,
      title: 'Approve order',
      subtitle: isOwner
          ? 'Add an exception reason only if overriding credit limit.'
          : 'Stock and credit limit will be checked.',
      submitLabel: 'Approve',
      fields: [
        if (isOwner)
          const ActionField(
            name: 'reason',
            label: 'Credit exception reason',
            hint: 'Optional override reason',
            required: false,
          ),
      ],
      onSubmit: (v) async {
        final reason = (v['reason'] ?? '').trim();
        await _client(ref).approveOrder(
          token: s.token,
          company: s.company,
          orderId: id,
          expectedVersion: version,
          exceptionDecision: reason.isNotEmpty ? {'reason': reason} : null,
        );
      },
    );
    if (ok && context.mounted) _refresh(context, ref, scope, 'Order approved');
  }

  Future<void> _cancelOrder(
    BuildContext context,
    WidgetRef ref,
    SessionState s,
    ScopeKey scope,
    String id,
    int version,
  ) async {
    final ok = await showActionFormSheet(
      context: context,
      title: 'Cancel remaining qty',
      submitLabel: 'Cancel remainder',
      fields: const [
        ActionField(name: 'reason', label: 'Reason', required: false),
      ],
      onSubmit: (v) async {
        await _client(ref).cancelOrderRemainder(
          token: s.token,
          company: s.company,
          orderId: id,
          expectedVersion: version,
          reason: (v['reason'] ?? '').isEmpty ? null : v['reason'],
        );
      },
    );
    if (ok && context.mounted) _refresh(context, ref, scope, 'Remainder cancelled');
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
    final ordersAsync = ref.watch(ordersProvider(scope));
    final canWrite = _orderWriteRoles.contains(session.role);
    final canApprove = _orderApproveRoles.contains(session.role);
    final isOwner = session.role == 'OWNER';

    return Scaffold(
      appBar: AppBar(title: const Text('Orders')),
      floatingActionButton: canWrite
          ? FloatingActionButton.extended(
              onPressed: () => _createOrder(context, ref, session, scope),
              icon: const Icon(Icons.add_rounded),
              label: const Text('New order'),
            )
          : null,
      body: SafeArea(
        child: Column(
          children: [
            if (isOwner)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
                child: Row(
                  children: [
                    ActionChip(
                      avatar: const Icon(Icons.sell_outlined, size: 16),
                      label: const Text('Set price'),
                      onPressed: () => _setPrice(context, ref, session),
                    ),
                    const SizedBox(width: 8),
                    ActionChip(
                      avatar: const Icon(Icons.credit_score_outlined, size: 16),
                      label: const Text('Credit limit'),
                      onPressed: () => _setTerms(context, ref, session),
                    ),
                  ],
                ),
              ),
            Expanded(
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
                      padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
                      itemCount: items.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (context, index) {
                        final order = items[index];
                        final id = (order['id'] ?? '').toString();
                        final refNo = (order['number'] ?? id).toString();
                        final status = (order['status'] ?? 'UNKNOWN').toString().toUpperCase();
                        final version = (order['version'] is int)
                            ? order['version'] as int
                            : int.tryParse('${order['version'] ?? 1}') ?? 1;
                        final party = (order['partyCode'] ?? order['party'] ?? '—').toString();
                        final total = order['totalAmount'] ?? order['total'];
                        final createdAt = order['createdAt']?.toString();
                        final lines = order['lines'];
                        final lineCount = lines is List ? lines.length : null;

                        final canSubmit = canWrite && status == 'DRAFT';
                        final showApprove = canApprove && status == 'SUBMITTED';
                        final showCancel = canWrite &&
                            (status == 'APPROVED' || status == 'PARTIALLY_CANCELLED');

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
                                        '$status · v$version',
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
                                if (canSubmit || showApprove || showCancel) ...[
                                  const SizedBox(height: 10),
                                  Wrap(
                                    spacing: 8,
                                    children: [
                                      if (canSubmit)
                                        OutlinedButton(
                                          onPressed: () => _submitOrder(
                                            context,
                                            ref,
                                            session,
                                            scope,
                                            id,
                                            version,
                                          ),
                                          child: const Text('Submit'),
                                        ),
                                      if (showApprove)
                                        FilledButton(
                                          onPressed: () => _approveOrder(
                                            context,
                                            ref,
                                            session,
                                            scope,
                                            id,
                                            version,
                                          ),
                                          child: const Text('Approve'),
                                        ),
                                      if (showCancel)
                                        TextButton(
                                          style: TextButton.styleFrom(
                                            foregroundColor: AppTokens.error,
                                          ),
                                          onPressed: () => _cancelOrder(
                                            context,
                                            ref,
                                            session,
                                            scope,
                                            id,
                                            version,
                                          ),
                                          child: const Text('Cancel remainder'),
                                        ),
                                    ],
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
          ],
        ),
      ),
    );
  }
}
