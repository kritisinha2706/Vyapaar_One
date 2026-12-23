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
    final meta = dashboardAsync.asData?.value.meta ??
        syncAsync.asData?.value.meta;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Owner home'),
        actions: [
          if (meta?.fixture == true)
            const Padding(
              padding: EdgeInsets.only(right: 16),
              child: Center(child: DemoDataBadge()),
            ),
        ],
      ),
      body: SafeArea(
        child: RefreshIndicator(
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
            padding: const EdgeInsets.all(16),
            children: [
              _CompanyHeader(
                selectedCompany: session.company,
                cutoffText: meta == null ? null : formatIst(meta.cutoff),
                isStale: meta?.stale == true,
                lastAttempt: syncAsync.asData?.value.lastAttempt,
                isLoading: dashboardAsync.isLoading,
                onCompanyChanged: (company) {
                  ref.read(sessionProvider.notifier).switchCompany(company);
                },
              ),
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
                data: (summary) => _DashboardContent(summary: summary),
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

class _CompanyHeader extends StatelessWidget {
  const _CompanyHeader({
    required this.selectedCompany,
    required this.cutoffText,
    required this.isStale,
    required this.lastAttempt,
    required this.isLoading,
    required this.onCompanyChanged,
  });

  final String selectedCompany;
  final String? cutoffText;
  final bool isStale;
  final String? lastAttempt;
  final bool isLoading;
  final ValueChanged<String> onCompanyChanged;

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
                const Icon(Icons.business_rounded, size: 18, color: AppTokens.primary),
                const SizedBox(width: 8),
                const Text(
                  'Company',
                  style: TextStyle(
                    fontWeight: FontWeight.w600,
                    color: AppTokens.muted,
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: DropdownButtonHideUnderline(
                    child: DropdownButton<String>(
                      key: const Key('company-selector'),
                      isExpanded: true,
                      value: fixtureCompanies.contains(selectedCompany)
                          ? selectedCompany
                          : fixtureCompanies.first,
                      items: fixtureCompanies
                          .map((code) => DropdownMenuItem(
                                value: code,
                                child: Text(
                                  code,
                                  style: const TextStyle(
                                    fontWeight: FontWeight.w700,
                                    color: AppTokens.ink,
                                  ),
                                ),
                              ))
                          .toList(),
                      onChanged: (value) {
                        if (value != null) onCompanyChanged(value);
                      },
                    ),
                  ),
                ),
              ],
            ),
            const Divider(height: 16),
            Row(
              children: [
                Icon(
                  isLoading ? Icons.sync_rounded : Icons.schedule_rounded,
                  size: 16,
                  color: AppTokens.muted,
                ),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    isLoading
                        ? 'Loading $selectedCompany snapshot...'
                        : cutoffText != null
                            ? 'Last sync: $cutoffText'
                            : 'Last sync: not available',
                    style: const TextStyle(fontSize: 13, color: AppTokens.muted),
                  ),
                ),
                if (!isLoading && isStale)
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 8,
                      vertical: 4,
                    ),
                    decoration: BoxDecoration(
                      color: const Color(0xFFFEF3C7),
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(
                        color: AppTokens.warning.withValues(alpha: 0.45),
                      ),
                    ),
                    child: const Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Icon(
                          Icons.warning_amber_rounded,
                          size: 14,
                          color: AppTokens.warning,
                        ),
                        SizedBox(width: 4),
                        Text(
                          'Stale',
                          style: TextStyle(
                            color: AppTokens.warning,
                            fontWeight: FontWeight.w700,
                            fontSize: 12,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
            if (!isLoading && lastAttempt != null && lastAttempt != 'published') ...[
              const SizedBox(height: 8),
              StatusBanner(
                icon: Icons.info_outline_rounded,
                label: 'Last sync attempt: $lastAttempt (showing last good snapshot)',
                color: AppTokens.warning,
                backgroundColor: const Color(0xFFFEF3C7),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _DashboardLoadingCard extends StatelessWidget {
  const _DashboardLoadingCard();

  @override
  Widget build(BuildContext context) {
    return const Card(
      child: Padding(
        padding: EdgeInsets.all(28),
        child: Column(
          children: [
            CircularProgressIndicator(),
            SizedBox(height: 12),
            Text(
              'Loading figures...',
              style: TextStyle(color: AppTokens.muted, fontWeight: FontWeight.w500),
            ),
          ],
        ),
      ),
    );
  }
}

class _DashboardContent extends StatelessWidget {
  const _DashboardContent({required this.summary});

  final DashboardSummary summary;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (summary.meta.stale) ...[
          const StatusBanner(
            icon: Icons.warning_amber_rounded,
            label: 'Snapshot is stale. Figures reflect the last published cutoff.',
            color: AppTokens.warning,
            backgroundColor: Color(0xFFFEF3C7),
          ),
          const SizedBox(height: 12),
        ],
        Row(
          children: [
            Expanded(
              child: _MetricCard(
                label: 'Sales',
                value: formatInr(summary.sales),
                icon: Icons.trending_up_rounded,
                accentColor: AppTokens.success,
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _MetricCard(
                label: 'Purchases',
                value: formatInr(summary.purchases),
                icon: Icons.shopping_cart_outlined,
                accentColor: AppTokens.primary,
              ),
            ),
          ],
        ),
        const SizedBox(height: 12),
        _MetricCard(
          label: 'Outstanding',
          subtitle: 'All open bills (overdue is included below, not added)',
          value: formatInr(summary.outstanding),
          icon: Icons.account_balance_wallet_outlined,
          accentColor: AppTokens.primary,
          onTap: () => context.go('/parties'),
        ),
        const SizedBox(height: 12),
        _MetricCard(
          label: 'Overdue',
          subtitle: 'Past due date relative to ${formatDate(summary.meta.date)}',
          value: formatInr(summary.overdue),
          icon: Icons.warning_amber_rounded,
          accentColor: AppTokens.error,
          onTap: () => context.go('/parties'),
        ),
        const SizedBox(height: 12),
        Card(
          child: InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: () => context.go('/parties'),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
              child: Row(
                children: [
                  const Icon(
                    Icons.help_outline_rounded,
                    color: AppTokens.warning,
                  ),
                  const SizedBox(width: 12),
                  const Expanded(
                    child: Text(
                      'Unknown due date',
                      style: TextStyle(
                        fontWeight: FontWeight.w600,
                        color: AppTokens.ink,
                      ),
                    ),
                  ),
                  Text(
                    formatInr(summary.unknownDue),
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 16,
                      color: AppTokens.warning,
                    ),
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
        ),
      ],
    );
  }
}

class _MetricCard extends StatelessWidget {
  const _MetricCard({
    required this.label,
    required this.value,
    required this.icon,
    required this.accentColor,
    this.subtitle,
    this.onTap,
  });

  final String label;
  final String? subtitle;
  final String value;
  final IconData icon;
  final Color accentColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = Padding(
      padding: const EdgeInsets.all(16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Icon(icon, size: 18, color: accentColor),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    fontWeight: FontWeight.w600,
                    color: AppTokens.muted,
                    fontSize: 13,
                  ),
                ),
              ),
              if (onTap != null)
                const Icon(
                  Icons.chevron_right_rounded,
                  size: 20,
                  color: AppTokens.muted,
                ),
            ],
          ),
          const SizedBox(height: 8),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                color: accentColor == AppTokens.error
                    ? AppTokens.error
                    : AppTokens.ink,
              ),
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: 4),
            Text(
              subtitle!,
              style: const TextStyle(fontSize: 12, color: AppTokens.muted),
            ),
          ],
        ],
      ),
    );

    return Card(
      child: onTap == null
          ? content
          : InkWell(
              borderRadius: BorderRadius.circular(12),
              onTap: onTap,
              child: content,
            ),
    );
  }
}
