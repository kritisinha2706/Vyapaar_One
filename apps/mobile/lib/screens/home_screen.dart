import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../format.dart';
import '../models.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final dashboardAsync = ref.watch(dashboardProvider(scope));
    final syncAsync = ref.watch(syncStatusProvider(scope));
    final meta = dashboardAsync.asData?.value.meta ?? syncAsync.asData?.value.meta;
    final initials = session.displayName.trim().isNotEmpty
        ? session.displayName.trim().substring(0, 1).toUpperCase()
        : 'V';

    return Scaffold(
      body: SafeArea(
        child: RefreshIndicator(
          color: AppTokens.primaryEmerald,
          onRefresh: () async {
            ref.invalidate(dashboardProvider(scope));
            ref.invalidate(syncStatusProvider(scope));
            await Future.wait([
              ref
                  .read(dashboardProvider(scope).future)
                  .then<void>((_) {}, onError: (_) {}),
              ref
                  .read(syncStatusProvider(scope).future)
                  .then<void>((_) {}, onError: (_) {}),
            ]);
          },
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 20),
            children: [
              // O01 Top Bar: Logo Mark + Company Dropdown Pill + Role Avatar
              Row(
                children: [
                  const VyaparLogoMark(size: 36, borderRadius: 10),
                  const SizedBox(width: 10),
                  Container(
                    height: 36,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: AppTokens.cardBorder),
                    ),
                    child: DropdownButtonHideUnderline(
                      child: DropdownButton<String>(
                        key: const Key('company-selector'),
                        isDense: true,
                        value: fixtureCompanies.contains(session.company)
                            ? session.company
                            : fixtureCompanies.first,
                        icon: const Icon(
                          Icons.keyboard_arrow_down_rounded,
                          size: 18,
                          color: AppTokens.muted,
                        ),
                        items: fixtureCompanies
                            .map((code) => DropdownMenuItem(
                                  value: code,
                                  child: Text(
                                    code,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                      color: AppTokens.ink,
                                    ),
                                  ),
                                ))
                            .toList(),
                        onChanged: (value) {
                          if (value != null) {
                            ref
                                .read(sessionProvider.notifier)
                                .switchCompany(value);
                          }
                        },
                      ),
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Sync status',
                    onPressed: () => context.push('/sync'),
                    style: IconButton.styleFrom(
                      backgroundColor: Colors.white,
                      side: const BorderSide(color: AppTokens.cardBorder),
                      minimumSize: const Size(38, 38),
                    ),
                    icon: const Icon(
                      Icons.sync_rounded,
                      size: 18,
                      color: AppTokens.ink,
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    width: 36,
                    height: 36,
                    alignment: Alignment.center,
                    decoration: const BoxDecoration(
                      color: AppTokens.darkEmerald,
                      shape: BoxShape.circle,
                    ),
                    child: Text(
                      initials,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w700,
                        fontSize: 14,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 18),

              // Greeting & Sync Meta Row
              Row(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          session.displayName,
                          style: Theme.of(context).textTheme.headlineSmall,
                          overflow: TextOverflow.ellipsis,
                        ),
                        const SizedBox(height: 2),
                        Text(
                          dashboardAsync.isLoading
                              ? 'Loading ${session.company} snapshot...'
                              : meta != null
                                  ? 'Last sync: ${formatIst(meta.cutoff)}'
                                  : 'Last sync: not available',
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTokens.muted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  PillBadge(
                    label: session.role,
                    color: AppTokens.onSoftMint,
                    backgroundColor: AppTokens.softMint,
                  ),
                ],
              ),
              if (!dashboardAsync.isLoading &&
                  syncAsync.asData?.value.lastAttempt != null &&
                  syncAsync.asData!.value.lastAttempt != 'published') ...[
                const SizedBox(height: 12),
                StatusBanner(
                  icon: Icons.info_outline_rounded,
                  label:
                      'Last sync attempt: ${syncAsync.asData!.value.lastAttempt} (showing last good snapshot)',
                  color: AppTokens.warning,
                  backgroundColor: AppTokens.warningTint,
                ),
              ],
              const SizedBox(height: 16),

              dashboardAsync.when(
                skipLoadingOnReload: false,
                skipLoadingOnRefresh: false,
                loading: () => const _DashboardLoadingCard(),
                error: (error, _) => Card(
                  child: ApiErrorView(
                    error: error,
                    fallbackTitle: 'Could not load dashboard',
                    onRetry: () {
                      ref.invalidate(dashboardProvider(scope));
                      ref.invalidate(syncStatusProvider(scope));
                    },
                  ),
                ),
                data: (summary) => _DashboardContent(
                  summary: summary,
                  role: session.role,
                ),
              ),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: () => context.go('/stock'),
                icon: const Icon(Icons.search_rounded),
                label: const Text('Search stock positions'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _DashboardLoadingCard extends StatelessWidget {
  const _DashboardLoadingCard();

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(32),
      decoration: BoxDecoration(
        color: AppTokens.darkEmerald,
        borderRadius: BorderRadius.circular(AppTokens.heroRadius),
      ),
      child: const Column(
        children: [
          CircularProgressIndicator(color: AppTokens.accentLime),
          SizedBox(height: 14),
          Text(
            'Loading figures...',
            style: TextStyle(
              color: AppTokens.softMint,
              fontWeight: FontWeight.w500,
            ),
          ),
        ],
      ),
    );
  }
}

class _DashboardContent extends StatelessWidget {
  const _DashboardContent({
    required this.summary,
    required this.role,
  });

  final DashboardSummary summary;
  final String role;

  double _toDouble(String raw) {
    final cleaned = raw.replaceAll(',', '').trim();
    return double.tryParse(cleaned) ?? 0.0;
  }

  @override
  Widget build(BuildContext context) {
    final salesVal = _toDouble(summary.sales);
    final purchasesVal = _toDouble(summary.purchases);
    final maxFlow = salesVal > purchasesVal ? salesVal : purchasesVal;
    final salesRatio = maxFlow > 0 ? (salesVal / maxFlow).clamp(0.05, 1.0) : 0.05;
    final purchasesRatio =
        maxFlow > 0 ? (purchasesVal / maxFlow).clamp(0.05, 1.0) : 0.05;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (summary.meta.stale) ...[
          const StatusBanner(
            icon: Icons.warning_amber_rounded,
            label: 'Snapshot is stale. Figures reflect the last published cutoff.',
            color: AppTokens.warning,
            backgroundColor: AppTokens.warningTint,
          ),
          const SizedBox(height: 12),
        ],

        // O01 Dark Emerald Hero Sales Card
        HeroMetricCard(
          label: 'Sales',
          value: formatInr(summary.sales),
          badge: PillBadge(
            label: summary.meta.stale ? 'Stale' : 'Published',
            color: summary.meta.stale ? AppTokens.ink : AppTokens.onAccentLime,
            backgroundColor:
                summary.meta.stale ? AppTokens.warningTint : AppTokens.accentLime,
          ),
          chart: Column(
            children: [
              Row(
                children: [
                  Expanded(
                    flex: (salesRatio * 100).round().clamp(5, 100),
                    child: Container(
                      height: 6,
                      decoration: BoxDecoration(
                        color: AppTokens.accentLime,
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    flex: ((1 - salesRatio) * 100).round().clamp(1, 95),
                    child: Container(
                      height: 6,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.14),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    flex: (purchasesRatio * 100).round().clamp(5, 100),
                    child: Container(
                      height: 4,
                      decoration: BoxDecoration(
                        color: AppTokens.softMint.withValues(alpha: 0.75),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                  const SizedBox(width: 4),
                  Expanded(
                    flex: ((1 - purchasesRatio) * 100).round().clamp(1, 95),
                    child: Container(
                      height: 4,
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.10),
                        borderRadius: BorderRadius.circular(99),
                      ),
                    ),
                  ),
                ],
              ),
            ],
          ),
          footerLabel: 'Purchases',
          footerValue: formatInr(summary.purchases),
        ),
        const SizedBox(height: 12),

        // 2-Column Bento KPI Row (Outstanding & Overdue)
        Row(
          children: [
            Expanded(
              child: _BentoMetricTile(
                label: 'Outstanding',
                value: formatInr(summary.outstanding),
                subtitle: 'All open bills',
                icon: Icons.account_balance_wallet_outlined,
                iconColor: AppTokens.primaryEmerald,
                iconBg: AppTokens.softMint,
                valueColor: AppTokens.ink,
                onTap: () => context.go('/parties'),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _BentoMetricTile(
                label: 'Overdue',
                value: formatInr(summary.overdue),
                subtitle: 'vs ${formatDate(summary.meta.date)}',
                icon: Icons.schedule_rounded,
                iconColor: AppTokens.error,
                iconBg: AppTokens.errorTint,
                valueColor: AppTokens.error,
                onTap: () => context.go('/parties'),
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),

        // Quick Actions Strip (O01)
        const Text(
          'Quick Actions',
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: AppTokens.ink,
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(
              child: _QuickActionTile(
                icon: Icons.warehouse_outlined,
                label: 'Inventory',
                onTap: () => context.push('/inventory'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _QuickActionTile(
                icon: Icons.receipt_long_outlined,
                label: 'Bills',
                onTap: () => context.go('/parties'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _QuickActionTile(
                icon: Icons.assignment_outlined,
                label: 'Orders',
                onTap: () => context.push('/orders'),
              ),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: _QuickActionTile(
                icon: role == 'ACCOUNTANT'
                    ? Icons.account_balance_outlined
                    : Icons.sync_rounded,
                label: role == 'ACCOUNTANT' ? 'Desk' : 'Sync',
                onTap: () => context.push(
                  role == 'ACCOUNTANT' ? '/accounting' : '/sync',
                ),
              ),
            ),
          ],
        ),
        const SizedBox(height: 14),

        // Unknown Due Date Card
        Card(
          child: InkWell(
            borderRadius: BorderRadius.circular(AppTokens.cardRadius),
            onTap: () => context.go('/parties'),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
              child: Row(
                children: [
                  Container(
                    width: 38,
                    height: 38,
                    decoration: BoxDecoration(
                      color: AppTokens.warningTint,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Icon(
                      Icons.help_outline_rounded,
                      size: 20,
                      color: AppTokens.warning,
                    ),
                  ),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'Unknown due date',
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                            color: AppTokens.ink,
                          ),
                        ),
                        SizedBox(height: 1),
                        Text(
                          'Included in outstanding, excluded from overdue',
                          style: TextStyle(
                            fontSize: 11.5,
                            color: AppTokens.muted,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    formatInr(summary.unknownDue),
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 15,
                      color: AppTokens.warning,
                      fontFeatures: AppTokens.tabular,
                    ),
                  ),
                  const SizedBox(width: 2),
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
      ],
    );
  }
}

class _BentoMetricTile extends StatelessWidget {
  const _BentoMetricTile({
    required this.label,
    required this.value,
    required this.subtitle,
    required this.icon,
    required this.iconColor,
    required this.iconBg,
    required this.valueColor,
    this.onTap,
  });

  final String label;
  final String value;
  final String subtitle;
  final IconData icon;
  final Color iconColor;
  final Color iconBg;
  final Color valueColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = Padding(
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontWeight: FontWeight.w600,
                    color: AppTokens.muted,
                    fontSize: 12.5,
                  ),
                ),
              ),
              Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  color: iconBg,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: Icon(icon, size: 16, color: iconColor),
              ),
            ],
          ),
          const SizedBox(height: 10),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w800,
                color: valueColor,
                letterSpacing: -0.3,
                fontFeatures: AppTokens.tabular,
              ),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            subtitle,
            style: const TextStyle(fontSize: 11.5, color: AppTokens.muted),
          ),
        ],
      ),
    );

    return Card(
      child: onTap == null
          ? content
          : InkWell(
              borderRadius: BorderRadius.circular(AppTokens.cardRadius),
              onTap: onTap,
              child: content,
            ),
    );
  }
}

class _QuickActionTile extends StatelessWidget {
  const _QuickActionTile({
    required this.icon,
    required this.label,
    required this.onTap,
  });

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(AppTokens.cardRadius),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 4),
          child: Column(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: AppTokens.softMint,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(
                  icon,
                  size: 19,
                  color: AppTokens.primaryEmerald,
                ),
              ),
              const SizedBox(height: 6),
              Text(
                label,
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppTokens.ink,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
