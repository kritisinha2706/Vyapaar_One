import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'screens/accounting_screen.dart';
import 'screens/denied_screen.dart';
import 'screens/dealer_screen.dart';
import 'screens/home_screen.dart';
import 'screens/inventory_screen.dart';
import 'screens/login_screen.dart';
import 'screens/more_screen.dart';
import 'screens/orders_screen.dart';
import 'screens/parties_screen.dart';
import 'screens/shell_screen.dart';
import 'screens/signup_screen.dart';
import 'screens/stock_screen.dart';
import 'screens/sync_screen.dart';
import 'screens/team_screen.dart';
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
        return (location == '/login' || location == '/signup') ? null : '/login';
      }

      if (!session.isAuthorizedRole) {
        return location == '/denied' ? null : '/denied';
      }

      if (location == '/login' || location == '/signup' || location == '/denied') {
        return homeRouteForRole(session.role);
      }

      if (!canRoleAccessRoute(session.role, location)) {
        return homeRouteForRole(session.role);
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/login',
        builder: (context, state) => const LoginScreen(),
      ),
      GoRoute(
        path: '/signup',
        builder: (context, state) => const SignupScreen(),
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
            path: '/inventory',
            builder: (context, state) => const InventoryScreen(),
          ),
          GoRoute(
            path: '/orders',
            builder: (context, state) => const OrdersScreen(),
          ),
          GoRoute(
            path: '/accounting',
            builder: (context, state) => const AccountingScreen(),
          ),
          GoRoute(
            path: '/sync',
            builder: (context, state) => const SyncScreen(),
          ),
          GoRoute(
            path: '/team',
            builder: (context, state) => const TeamScreen(),
          ),
          GoRoute(
            path: '/yard',
            builder: (context, state) => _YardRouteScreen(
              sku: state.uri.queryParameters['sku'],
            ),
          ),
          GoRoute(
            path: '/dealer',
            builder: (context, state) => _DealerRouteScreen(
              partyCode: state.uri.queryParameters['party'],
              godown: state.uri.queryParameters['godown'],
            ),
          ),
        ],
      ),
    ],
  );
});

int _routeIdempotencySeq = 0;

String _nextIdempotencyKey(String prefix) {
  _routeIdempotencySeq += 1;
  return '$prefix-${DateTime.now().microsecondsSinceEpoch}-$_routeIdempotencySeq';
}

class _YardRouteScreen extends ConsumerStatefulWidget {
  const _YardRouteScreen({this.sku});

  final String? sku;

  @override
  ConsumerState<_YardRouteScreen> createState() => _YardRouteScreenState();
}

class _YardRouteScreenState extends ConsumerState<_YardRouteScreen> {
  String? _idempotencyKey;
  String? _lastPayloadKey;

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final sku = (widget.sku != null && widget.sku!.trim().isNotEmpty)
        ? widget.sku!.trim()
        : 'T12';

    return YardScreen(
      onSubmit: (draft) async {
        final lines = <Map<String, String>>[
          {
            'sku': sku,
            'qty': draft.allocatedKg.toString(),
            'unit': 'kg',
          },
        ];
        final payloadKey = jsonEncode({
          'company': session.company,
          'vehicleNo': draft.vehicleNo,
          'grossKg': draft.grossKg.toString(),
          'tareKg': draft.tareKg.toString(),
          'lines': lines,
        });
        if (_idempotencyKey == null || _lastPayloadKey != payloadKey) {
          _idempotencyKey = _nextIdempotencyKey('yard');
          _lastPayloadKey = payloadKey;
        }
        final key = _idempotencyKey!;
        await ref.read(pilotApiClientProvider).submitDispatch(
              token: session.token,
              company: session.company,
              vehicleNo: draft.vehicleNo,
              grossKg: draft.grossKg.toString(),
              tareKg: draft.tareKg.toString(),
              lines: lines,
              idempotencyKey: key,
            );
        _idempotencyKey = null;
        _lastPayloadKey = null;
        if (context.mounted) {
          ScaffoldMessenger.of(context).showSnackBar(
            const SnackBar(content: Text('Dispatch submitted')),
          );
        }
      },
    );
  }
}

class _DealerRouteScreen extends ConsumerStatefulWidget {
  const _DealerRouteScreen({this.partyCode, this.godown});

  final String? partyCode;
  final String? godown;

  @override
  ConsumerState<_DealerRouteScreen> createState() => _DealerRouteScreenState();
}

class _DealerRouteScreenState extends ConsumerState<_DealerRouteScreen> {
  String? _idempotencyKey;
  String? _lastPayloadKey;

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final partyOverride = widget.partyCode?.trim() ?? '';
    final godown = widget.godown?.trim() ?? '';

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final catalogueAsync = ref.watch(dealerCatalogueResultProvider(scope));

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
          onRetry: () => ref.invalidate(dealerCatalogueResultProvider(scope)),
        ),
      ),
      data: (result) {
        final partyCode = partyOverride.isNotEmpty
            ? partyOverride
            : (result.partyCode ?? '');
        return DealerCheckoutScreen(
          catalogue: result.items,
          unresolvedCharges: const ['Freight (confirm before dispatch)'],
          onSubmitWithDetails: (
            lines, {
            required shipToAddress,
            required requestedDate,
          }) async {
            final payloadLines = lines
                .map((line) => <String, dynamic>{
                      'sku': line.item.sku,
                      'qty': line.quantity.toString(),
                      'unit': line.item.unit,
                    })
                .toList();
            final payloadKey = jsonEncode({
              'company': session.company,
              'partyCode': partyCode,
              'godown': godown,
              'shipToAddress': shipToAddress,
              'requestedDate': requestedDate,
              'freightPayer': 'To-pay (dealer)',
              'lines': payloadLines,
            });
            if (_idempotencyKey == null || _lastPayloadKey != payloadKey) {
              _idempotencyKey = _nextIdempotencyKey('dealer');
              _lastPayloadKey = payloadKey;
            }
            final key = _idempotencyKey!;
            final orderRef =
                await ref.read(pilotApiClientProvider).submitDealerOrder(
                      token: session.token,
                      company: session.company,
                      partyCode: partyCode,
                      lines: payloadLines,
                      shipToAddress: shipToAddress,
                      requestedDate: requestedDate,
                      freightPayer: 'To-pay (dealer)',
                      godown: godown,
                      idempotencyKey: key,
                    );
            _idempotencyKey = null;
            _lastPayloadKey = null;
            return orderRef;
          },
        );
      },
    );
  }
}
