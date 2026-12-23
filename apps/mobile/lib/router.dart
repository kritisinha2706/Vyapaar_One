import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'screens/denied_screen.dart';
import 'screens/dealer_screen.dart';
import 'screens/home_screen.dart';
import 'screens/login_screen.dart';
import 'screens/more_screen.dart';
import 'screens/parties_screen.dart';
import 'screens/shell_screen.dart';
import 'screens/stock_screen.dart';
import 'screens/yard_screen.dart';
import 'state.dart';
import 'widgets.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  _RouterRefreshNotifier(Ref ref) {
    ref.listen<SessionState?>(sessionProvider, (_, _) => notifyListeners());
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = _RouterRefreshNotifier(ref);
  ref.onDispose(refresh.dispose);

  return GoRouter(
    initialLocation: '/login',
    refreshListenable: refresh,
    redirect: (context, state) {
      final session = ref.read(sessionProvider);
      final location = state.matchedLocation;

      if (session == null) {
        return location == '/login' ? null : '/login';
      }

      if (!session.isAuthorizedRole) {
        return location == '/denied' ? null : '/denied';
      }

      if (location == '/login' || location == '/denied') {
        return '/home';
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: '/denied',
        builder: (context, state) => const DeniedScreen(),
      ),
      ShellRoute(
        builder: (context, state, child) => ShellScreen(child: child),
        routes: [
          GoRoute(
            path: '/home',
            builder: (context, state) => const HomeScreen(),
          ),
          GoRoute(
            path: '/stock',
            builder: (context, state) => const StockListScreen(),
            routes: [
              GoRoute(
                path: ':yard/:sku',
                builder: (context, state) => StockDetailScreen(
                  yard: state.pathParameters['yard'] ?? '',
                  sku: state.pathParameters['sku'] ?? '',
                ),
              ),
            ],
          ),
          GoRoute(
            path: '/parties',
            builder: (context, state) => const PartiesScreen(),
          ),
          GoRoute(
            path: '/more',
            builder: (context, state) => const MoreScreen(),
          ),
          GoRoute(
            path: '/yard',
            builder: (context, state) => const _YardRouteScreen(),
          ),
          GoRoute(
            path: '/dealer',
            builder: (context, state) => const _DealerRouteScreen(),
          ),
        ],
      ),
    ],
  );
});

class _YardRouteScreen extends ConsumerWidget {
  const _YardRouteScreen();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    return YardScreen(
      onSubmit: (draft) async {
        await ref.read(pilotApiClientProvider).submitDispatch(
              token: session.token,
              company: session.company,
              vehicleNo: draft.vehicleNo,
              grossKg: draft.grossKg.toString(),
              tareKg: draft.tareKg.toString(),
              lines: [
                {
                  'sku': 'T12',
                  'qty': draft.allocatedKg.toString(),
                  'unit': 'kg',
                },
              ],
            );
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Dispatch submitted')),
          );
        }
      },
    );
  }
}

class _DealerRouteScreen extends ConsumerWidget {
  const _DealerRouteScreen();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final catalogueAsync = ref.watch(dealerCatalogueProvider(scope));

    return catalogueAsync.when(
      loading: () => Scaffold(
        appBar: AppBar(title: const Text('Dealer checkout')),
        body: const Center(child: CircularProgressIndicator()),
      ),
      error: (error, _) => Scaffold(
        appBar: AppBar(title: const Text('Dealer checkout')),
        body: ApiErrorView(
          error: error,
          fallbackTitle: 'Could not load catalogue',
          onRetry: () => ref.invalidate(dealerCatalogueProvider(scope)),
        ),
      ),
      data: (items) => DealerCheckoutScreen(
        catalogue: items,
        unresolvedCharges: const ['Freight (confirm before dispatch)'],
        onSubmit: (lines) {
          return ref.read(pilotApiClientProvider).submitDealerOrder(
                token: session.token,
                company: session.company,
                partyCode: 'D01',
                lines: lines
                    .map((line) => {
                          'sku': line.item.sku,
                          'qty': line.quantity.toString(),
                          'unit': line.item.unit,
                        })
                    .toList(),
                shipToAddress: 'Not specified',
                requestedDate: 'Not specified',
                freightPayer: 'To-pay (dealer)',
              );
        },
      ),
    );
  }
}
