import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../state.dart';
import '../theme.dart';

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

    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _InfoRow(
                      icon: Icons.person_outline_rounded,
                      label: 'User',
                      value: session?.displayName ?? 'Signed out',
                    ),
                    const Divider(height: 20),
                    _InfoRow(
                      icon: Icons.verified_user_outlined,
                      label: 'Role',
                      value: session?.role ?? '-',
                    ),
                    const Divider(height: 20),
                    _InfoRow(
                      icon: Icons.business_rounded,
                      label: 'Company',
                      value: session?.company ?? '-',
                    ),
                    const Divider(height: 20),
                    _InfoRow(
                      icon: Icons.dns_outlined,
                      label: 'API base URL',
                      value: baseUrl,
                    ),
                  ],
                ),
              ),
            ),
            if (visibleItems.isNotEmpty) ...[
              const SizedBox(height: 12),
              Card(
                child: Column(
                  children: [
                    for (var i = 0; i < visibleItems.length; i++) ...[
                      if (i > 0) const Divider(height: 1),
                      ListTile(
                        leading: Icon(visibleItems[i].icon, color: AppTokens.primary),
                        title: Text(visibleItems[i].title),
                        subtitle: Text(visibleItems[i].subtitle),
                        trailing: const Icon(Icons.chevron_right_rounded),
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
        Icon(icon, size: 20, color: AppTokens.primary),
        const SizedBox(width: 12),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: const TextStyle(fontSize: 12, color: AppTokens.muted),
              ),
              const SizedBox(height: 2),
              Text(
                value,
                style: const TextStyle(
                  fontSize: 14,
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
