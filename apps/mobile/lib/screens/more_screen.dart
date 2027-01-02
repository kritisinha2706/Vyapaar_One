import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  static const _menuItems = [
    (
      route: '/team',
      icon: Icons.group_outlined,
      title: 'Team & Access',
      subtitle: 'Manage user roles & godown access',
    ),
    (
      route: '/inventory',
      icon: Icons.inventory_2_outlined,
      title: 'Inventory',
      subtitle: 'Stock, damage, POs, transfers & counts',
    ),
    (
      route: '/orders',
      icon: Icons.assignment_outlined,
      title: 'Orders',
      subtitle: 'Create, submit, approve & price orders',
    ),
    (
      route: '/accounting',
      icon: Icons.account_balance_outlined,
      title: 'Accounting',
      subtitle: 'Invoices, payments, posting & dispatches',
    ),
    (
      route: '/sync',
      icon: Icons.sync_rounded,
      title: 'Sync status',
      subtitle: 'Published cutoff & recent attempts',
    ),
    (
      route: '/yard',
      icon: Icons.local_shipping_outlined,
      title: 'Yard dispatch',
      subtitle: 'Weighbridge dispatch & allocation',
    ),
    (
      route: '/dealer',
      icon: Icons.shopping_cart_outlined,
      title: 'Dealer checkout',
      subtitle: 'Catalogue & order placement',
    ),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final baseUrl = ref.watch(apiBaseUrlProvider);
    final role = session?.role ?? '';
    final visibleItems = _menuItems
        .where((item) => canRoleAccessRoute(role, item.route))
        .toList();

    final initials = (session?.displayName.trim().isNotEmpty ?? false)
        ? session!.displayName.trim().substring(0, 1).toUpperCase()
        : 'V';

    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            // Profile Hero Card
            Container(
              padding: const EdgeInsets.all(18),
              decoration: BoxDecoration(
                color: AppTokens.darkEmerald,
                borderRadius: BorderRadius.circular(AppTokens.heroRadius),
              ),
              child: Row(
                children: [
                  Container(
                    width: 48,
                    height: 48,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: AppTokens.primaryEmerald,
                      borderRadius: BorderRadius.circular(14),
                      border: Border.all(
                        color: AppTokens.accentLime.withValues(alpha: 0.4),
                      ),
                    ),
                    child: Text(
                      initials,
                      style: const TextStyle(
                        color: AppTokens.accentLime,
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          session?.displayName ?? 'Signed out',
                          style: const TextStyle(
                            color: Colors.white,
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Row(
                          children: [
                            PillBadge(
                              label: session?.role ?? '-',
                              color: AppTokens.onAccentLime,
                              backgroundColor: AppTokens.accentLime,
                            ),
                            const SizedBox(width: 8),
                            Flexible(
                              child: Text(
                                session?.company ?? '-',
                                style: const TextStyle(
                                  color: AppTokens.softMint,
                                  fontSize: 12.5,
                                  fontWeight: FontWeight.w500,
                                ),
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 14),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: _InfoRow(
                  icon: Icons.dns_outlined,
                  label: 'API base URL',
                  value: baseUrl,
                ),
              ),
            ),
            if (visibleItems.isNotEmpty) ...[
              const SizedBox(height: 14),
              const Text(
                'Modules',
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: AppTokens.muted,
                ),
              ),
              const SizedBox(height: 8),
              Card(
                child: Column(
                  children: [
                    for (var i = 0; i < visibleItems.length; i++) ...[
                      if (i > 0) const Divider(height: 1),
                      ListTile(
                        leading: Container(
                          width: 38,
                          height: 38,
                          decoration: BoxDecoration(
                            color: AppTokens.softMint,
                            borderRadius: BorderRadius.circular(10),
                          ),
                          child: Icon(
                            visibleItems[i].icon,
                            color: AppTokens.primaryEmerald,
                            size: 20,
                          ),
                        ),
                        title: Text(
                          visibleItems[i].title,
                          style: const TextStyle(
                            fontWeight: FontWeight.w600,
                            fontSize: 14.5,
                          ),
                        ),
                        subtitle: Text(
                          visibleItems[i].subtitle,
                          style: const TextStyle(
                            fontSize: 12,
                            color: AppTokens.muted,
                          ),
                        ),
                        trailing: const Icon(
                          Icons.chevron_right_rounded,
                          color: AppTokens.muted,
                        ),
                        onTap: () => context.push(visibleItems[i].route),
                      ),
                    ],
                  ],
                ),
              ),
            ],
            const SizedBox(height: 20),
            FilledButton.icon(
              key: const Key('logout-button'),
              style: FilledButton.styleFrom(
                backgroundColor: AppTokens.error,
              ),
              onPressed: () {
                ref.read(sessionProvider.notifier).logout();
              },
              icon: const Icon(Icons.logout_rounded),
              label: const Text('Logout'),
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoRow extends StatelessWidget {
  const _InfoRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: AppTokens.surfaceSecondary,
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 18, color: AppTokens.primaryEmerald),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: const TextStyle(fontSize: 11.5, color: AppTokens.muted),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                style: const TextStyle(
                  fontSize: 13.5,
                  fontWeight: FontWeight.w600,
                  color: AppTokens.ink,
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
