import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../state.dart';
import '../theme.dart';

class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final baseUrl = ref.watch(apiBaseUrlProvider);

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
            const SizedBox(height: 12),
            Card(
              child: Column(
                children: [
                  if (session?.role == 'OWNER' || session?.role == 'ADMIN') ...[
                    ListTile(
                      leading: const Icon(Icons.group_outlined, color: AppTokens.primary),
                      title: const Text('Team & Access'),
                      subtitle: const Text('Manage user roles & godown access'),
                      trailing: const Icon(Icons.chevron_right_rounded),
                      onTap: () => context.push('/team'),
                    ),
                    const Divider(height: 1),
                  ],
                  ListTile(
                    leading: const Icon(Icons.inventory_2_outlined, color: AppTokens.primary),
                    title: const Text('Inventory'),
                    subtitle: const Text('Stock, damage, POs, transfers & counts'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/inventory'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.assignment_outlined, color: AppTokens.primary),
                    title: const Text('Orders'),
                    subtitle: const Text('Create, submit, approve & price orders'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/orders'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.account_balance_outlined, color: AppTokens.primary),
                    title: const Text('Accounting'),
                    subtitle: const Text('Invoices, payments, posting & dispatches'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/accounting'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.sync_rounded, color: AppTokens.primary),
                    title: const Text('Sync status'),
                    subtitle: const Text('Published cutoff & recent attempts'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/sync'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.local_shipping_outlined, color: AppTokens.primary),
                    title: const Text('Yard dispatch'),
                    subtitle: const Text('Weighbridge dispatch & allocation'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/yard'),
                  ),
                  const Divider(height: 1),
                  ListTile(
                    leading: const Icon(Icons.shopping_cart_outlined, color: AppTokens.primary),
                    title: const Text('Dealer checkout'),
                    subtitle: const Text('Catalogue & order placement'),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/dealer'),
                  ),
                ],
              ),
            ),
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
