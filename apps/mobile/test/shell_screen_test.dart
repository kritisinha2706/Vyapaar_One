import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:vyapaar_mobile/screens/shell_screen.dart';
import 'package:vyapaar_mobile/state.dart';

class _FixedSession extends SessionNotifier {
  _FixedSession(this._role);
  final String _role;

  @override
  SessionState? build() => SessionState(
        token: 't',
        displayName: 'Test',
        role: _role,
        company: 'VYAPAAR-01',
        epoch: 1,
      );
}

Future<void> _pumpShell(WidgetTester tester, String role, String path) async {
  final router = GoRouter(
    initialLocation: path,
    routes: [
      ShellRoute(
        builder: (_, _, child) => ShellScreen(child: child),
        routes: [
          for (final r in [
            '/home',
            '/stock',
            '/parties',
            '/more',
            '/team',
            '/inventory',
            '/orders',
            '/dealer',
          ])
            GoRoute(path: r, builder: (_, _) => Text('page:$r')),
        ],
      ),
    ],
  );
  addTearDown(router.dispose);
  await tester.pumpWidget(
    ProviderScope(
      key: ValueKey('$role:$path'),
      overrides: [sessionProvider.overrideWith(() => _FixedSession(role))],
      child: MaterialApp.router(routerConfig: router),
    ),
  );
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('ShellScreen shows role-appropriate nav tabs', (tester) async {
    await _pumpShell(tester, 'YARD', '/inventory');
    expect(find.text('Inventory'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(find.text('Home'), findsNothing);
    expect(find.text('Stock'), findsNothing);
    expect(find.text('Parties'), findsNothing);
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, 0);

    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    expect(find.text('page:/more'), findsOneWidget);
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, 1);

    await _pumpShell(tester, 'OWNER', '/parties');
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Stock'), findsOneWidget);
    expect(find.text('Parties'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, 2);

    await _pumpShell(tester, 'DEALER', '/dealer');
    expect(find.text('Dealer'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(find.text('Stock'), findsNothing);

    await _pumpShell(tester, 'ADMIN', '/team');
    expect(find.text('Team'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(find.text('Parties'), findsNothing);

    await _pumpShell(tester, 'SALES', '/orders');
    expect(find.text('Orders'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(find.text('Home'), findsNothing);

    await _pumpShell(tester, 'ACCOUNTANT', '/stock');
    expect(find.text('Home'), findsOneWidget);
    expect(find.text('Stock'), findsOneWidget);
    expect(find.text('Parties'), findsOneWidget);
    expect(find.text('More'), findsOneWidget);
    expect(tester.widget<NavigationBar>(find.byType(NavigationBar)).selectedIndex, 1);
  });
}
