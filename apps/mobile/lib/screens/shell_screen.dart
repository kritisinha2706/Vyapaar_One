import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../state.dart';
import '../theme.dart';

typedef _NavTab = ({
  String route,
  String label,
  IconData icon,
  IconData selectedIcon,
});

const _moreTab = (
  route: '/more',
  label: 'More',
  icon: Icons.menu_rounded,
  selectedIcon: Icons.menu_rounded,
);

const _ownerTabs = <_NavTab>[
  (
    route: '/home',
    label: 'Home',
    icon: Icons.home_outlined,
    selectedIcon: Icons.home_rounded,
  ),
  (
    route: '/stock',
    label: 'Stock',
    icon: Icons.inventory_2_outlined,
    selectedIcon: Icons.inventory_2_rounded,
  ),
  (
    route: '/parties',
    label: 'Parties',
    icon: Icons.groups_outlined,
    selectedIcon: Icons.groups_rounded,
  ),
  _moreTab,
];

List<_NavTab> _tabsForRole(String role) {
  if (role == 'OWNER' || role == 'ACCOUNTANT') return _ownerTabs;
  final route = homeRouteForRole(role);
  final primary = switch (route) {
    '/team' => (
        route: route,
        label: 'Team',
        icon: Icons.group_outlined,
        selectedIcon: Icons.group_rounded,
      ),
    '/inventory' => (
        route: route,
        label: 'Inventory',
        icon: Icons.inventory_2_outlined,
        selectedIcon: Icons.inventory_2_rounded,
      ),
    '/orders' => (
        route: route,
        label: 'Orders',
        icon: Icons.assignment_outlined,
        selectedIcon: Icons.assignment_rounded,
      ),
    '/dealer' => (
        route: route,
        label: 'Dealer',
        icon: Icons.shopping_cart_outlined,
        selectedIcon: Icons.shopping_cart_rounded,
      ),
    _ => null,
  };
  return primary == null ? const [_moreTab] : [primary, _moreTab];
}

class ShellScreen extends ConsumerWidget {
  const ShellScreen({super.key, required this.child});

  final Widget child;

  int _selectedIndex(String location, List<_NavTab> tabs) {
    for (var i = 0; i < tabs.length; i++) {
      if (location.startsWith(tabs[i].route)) return i;
    }
    return 0;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final role = ref.watch(sessionProvider)?.role ?? '';
    final tabs = _tabsForRole(role);
    final location = GoRouterState.of(context).matchedLocation;
    final index = _selectedIndex(location, tabs);
    return Scaffold(
      body: child,
      bottomNavigationBar: tabs.length < 2
          ? null
          : DecoratedBox(
              decoration: const BoxDecoration(
                color: Colors.white,
                border: Border(
                  top: BorderSide(color: AppTokens.cardBorder),
                ),
              ),
              child: NavigationBar(
                selectedIndex: index,
                onDestinationSelected: (value) => context.go(tabs[value].route),
                destinations: [
                  for (final tab in tabs)
                    NavigationDestination(
                      icon: Icon(tab.icon),
                      selectedIcon: Icon(tab.selectedIcon),
                      label: tab.label,
                    ),
                ],
              ),
            ),
    );
  }
}
