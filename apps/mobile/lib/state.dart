import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'api_client.dart';
import 'models.dart';
import 'neon_auth_client.dart';
import 'screens/dealer_screen.dart';

const List<String> fixtureCompanies = ['SS-DEMO', 'OTHER-CO'];

class FixtureIdentity {
  const FixtureIdentity({
    required this.token,
    required this.displayName,
    required this.role,
    required this.description,
  });

  final String token;
  final String displayName;
  final String role;
  final String description;
}

const List<FixtureIdentity> fixtureIdentities = [
  FixtureIdentity(
    token: 'fixture-owner',
    displayName: 'Fixture Owner',
    role: 'OWNER',
    description: 'Owner access to SS-DEMO',
  ),
  FixtureIdentity(
    token: 'fixture-accountant',
    displayName: 'Fixture Accountant',
    role: 'ACCOUNTANT',
    description: 'Accountant access to SS-DEMO',
  ),
  FixtureIdentity(
    token: 'fixture-other-owner',
    displayName: 'Fixture Other Owner',
    role: 'OWNER',
    description: 'Owner access to OTHER-CO',
  ),
  FixtureIdentity(
    token: 'fixture-disabled',
    displayName: 'Fixture Disabled',
    role: 'DISABLED',
    description: 'Disabled membership (denied)',
  ),
  FixtureIdentity(
    token: 'fixture-unauth',
    displayName: 'Fixture Unassigned',
    role: 'NONE',
    description: 'No company role (denied)',
  ),
];

const Set<String> allowedMobileRoles = {
  'OWNER',
  'ADMIN',
  'ACCOUNTANT',
  'YARD',
  'SALES',
  'DEALER',
};

String homeRouteForRole(String role) {
  switch (role) {
    case 'OWNER':
    case 'ACCOUNTANT':
      return '/home';
    case 'ADMIN':
      return '/team';
    case 'YARD':
      return '/inventory';
    case 'SALES':
      return '/orders';
    case 'DEALER':
      return '/dealer';
    default:
      return '/denied';
  }
}

class SessionState {
  const SessionState({
    required this.token,
    required this.displayName,
    required this.role,
    required this.company,
    required this.epoch,
    this.authCookie,
    this.isNeonAuth = false,
  });

  final String token;
  final String displayName;
  final String role;
  final String company;
  final int epoch;
  final String? authCookie;
  final bool isNeonAuth;

  bool get isAuthorizedRole => allowedMobileRoles.contains(role);

  SessionState copyWith({
    String? company,
    int? epoch,
    String? authCookie,
    bool? isNeonAuth,
  }) {
    return SessionState(
      token: token,
      displayName: displayName,
      role: role,
      company: company ?? this.company,
      epoch: epoch ?? this.epoch,
      authCookie: authCookie ?? this.authCookie,
      isNeonAuth: isNeonAuth ?? this.isNeonAuth,
    );
  }
}

typedef ScopeKey = ({int epoch, String token, String company});
typedef StockScopeKey = ({
  int epoch,
  String token,
  String company,
  String yard,
  String sku,
});
typedef BillsScopeKey = ({
  int epoch,
  String token,
  String company,
  String party,
});

final apiBaseUrlProvider = Provider<String>((ref) => apiBaseUrl);

final pilotApiClientProvider = Provider<PilotApiClient>((ref) {
  return DioPilotApiClient(baseUrl: ref.watch(apiBaseUrlProvider));
});

final neonAuthClientProvider = Provider<NeonAuthClient>((ref) {
  return DioNeonAuthClient();
});

VyapaarApiClient _requireVyapaarClient(Ref ref) {
  final client = ref.watch(pilotApiClientProvider);
  if (client is VyapaarApiClient) return client;
  throw const PilotApiException(
    code: 'UNSUPPORTED_CLIENT',
    message: 'This API client does not support extended endpoints.',
  );
}

class SessionNotifier extends Notifier<SessionState?> {
  int _epochCounter = 0;

  @override
  SessionState? build() => null;

  void signIn({
    required FixtureIdentity identity,
    required String company,
  }) {
    _epochCounter += 1;
    state = SessionState(
      token: identity.token,
      displayName: identity.displayName,
      role: identity.role,
      company: company,
      epoch: _epochCounter,
    );
  }

  Future<void> _establishNeonSession(NeonAuthSession s) async {
    final company = state?.company ?? fixtureCompanies.first;
    final role = await _resolveRoleFromBackend(
      baseUrl: ref.read(apiBaseUrlProvider),
      token: s.token,
      company: company,
    );
    _epochCounter += 1;
    state = SessionState(
      token: s.token,
      displayName: s.user.name.isNotEmpty ? s.user.name : s.user.email,
      role: role,
      company: company,
      epoch: _epochCounter,
      authCookie: s.cookie,
      isNeonAuth: true,
    );
  }

  Future<void> signInWithEmail({
    required String email,
    required String password,
  }) async {
    final s = await ref
        .read(neonAuthClientProvider)
        .signInWithEmail(email: email, password: password);
    await _establishNeonSession(s);
  }

  Future<void> signUpWithEmail({
    required String name,
    required String email,
    required String password,
  }) async {
    final s = await ref
        .read(neonAuthClientProvider)
        .signUpWithEmail(name: name, email: email, password: password);
    await _establishNeonSession(s);
  }

  void switchCompany(String company) {
    final current = state;
    if (current == null || current.company == company) return;
    _epochCounter += 1;
    state = current.copyWith(company: company, epoch: _epochCounter);
  }

  void logout() {
    final current = state;
    if (current != null && current.isNeonAuth) {
      ref
          .read(neonAuthClientProvider)
          .signOut(cookie: current.authCookie)
          .catchError((_) {});
    }
    _epochCounter += 1;
    state = null;
    ref.invalidate(syncStatusProvider);
    ref.invalidate(dashboardProvider);
    ref.invalidate(stockProvider);
    ref.invalidate(openBillsProvider);
    ref.invalidate(dealerCatalogueProvider);
    ref.invalidate(syncAttemptsProvider);
    ref.invalidate(inventoryBalancesProvider);
    ref.invalidate(ordersProvider);
    ref.invalidate(invoicesProvider);
    ref.invalidate(paymentsProvider);
    ref.invalidate(postingJobsProvider);
    ref.invalidate(dispatchesProvider);
    ref.invalidate(membershipsProvider);
  }
}

final sessionProvider =
    NotifierProvider<SessionNotifier, SessionState?>(SessionNotifier.new);

Future<String> _resolveRoleFromBackend({
  required String baseUrl,
  required String token,
  required String company,
}) async {
  try {
    final dio = Dio(
      BaseOptions(
        baseUrl: baseUrl,
        connectTimeout: const Duration(seconds: 5),
        receiveTimeout: const Duration(seconds: 5),
      ),
    );
    final res = await dio.get<dynamic>(
      '/v1/me',
      queryParameters: {'company': company},
      options: Options(headers: {'Authorization': 'Bearer $token'}),
    );
    final data = res.data;
    if (data is Map) {
      final role = data['role']?.toString().trim();
      if (role != null && role.isNotEmpty) return role;
    }
    return 'NONE';
  } on DioException catch (err) {
    final status = err.response?.statusCode;
    if (status == 403) return 'NONE';
    if (status == 401) {
      throw const NeonAuthException(
        message: 'Session could not be verified by the API. Please sign in again.',
        statusCode: 401,
        code: 'UNAUTHORIZED',
      );
    }
    if (status == 404) return 'OWNER';
    throw NeonAuthException(
      message: status != null
          ? 'Server error while checking role (HTTP $status).'
          : 'Could not reach the API server ($baseUrl). Check your connection.',
      statusCode: status,
      code: status != null ? 'SERVER_ERROR' : 'NETWORK_ERROR',
    );
  } on NeonAuthException {
    rethrow;
  } catch (_) {
    throw const NeonAuthException(
      message: 'Unexpected error while checking account access.',
      code: 'UNKNOWN_ERROR',
    );
  }
}

final syncStatusProvider =
    FutureProvider.autoDispose.family<SyncStatus, ScopeKey>((ref, key) {
  return ref
      .watch(pilotApiClientProvider)
      .getSyncStatus(token: key.token, company: key.company);
});

final dashboardProvider =
    FutureProvider.autoDispose.family<DashboardSummary, ScopeKey>((ref, key) {
  return ref
      .watch(pilotApiClientProvider)
      .getDashboard(token: key.token, company: key.company);
});

final stockProvider =
    FutureProvider.autoDispose.family<StockResponse, StockScopeKey>((ref, key) {
  return ref.watch(pilotApiClientProvider).getStock(
        token: key.token,
        company: key.company,
        yard: key.yard.isEmpty ? null : key.yard,
        sku: key.sku.isEmpty ? null : key.sku,
      );
});

final openBillsProvider =
    FutureProvider.autoDispose.family<BillsResponse, BillsScopeKey>((ref, key) {
  return ref.watch(pilotApiClientProvider).getOpenBills(
        token: key.token,
        company: key.company,
        party: key.party,
      );
});

final dealerCatalogueProvider = FutureProvider.autoDispose
    .family<List<DealerCatalogueItem>, ScopeKey>((ref, key) {
  return ref.watch(pilotApiClientProvider).fetchDealerCatalogue(
        token: key.token,
        company: key.company,
      );
});

final syncAttemptsProvider = FutureProvider.autoDispose
    .family<SyncAttemptsResponse, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).getSyncAttempts(
    token: key.token,
    company: key.company,
  );
});

final inventoryBalancesProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).getInventoryBalances(
    token: key.token,
    company: key.company,
  );
});

final ordersProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).listOrders(
    token: key.token,
    company: key.company,
  );
});

final invoicesProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).listInvoices(
    token: key.token,
    company: key.company,
  );
});

final paymentsProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).listPayments(
    token: key.token,
    company: key.company,
  );
});

final postingJobsProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).listPostingJobs(
    token: key.token,
    company: key.company,
  );
});

final dispatchesProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).listDispatches(
    token: key.token,
    company: key.company,
  );
});

final membershipsProvider = FutureProvider.autoDispose
    .family<Map<String, dynamic>, ScopeKey>((ref, key) {
  return _requireVyapaarClient(ref).listMemberships(
    token: key.token,
    company: key.company,
  );
});
