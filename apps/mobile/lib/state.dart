import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'api_client.dart';
import 'models.dart';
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

const Set<String> allowedMobileRoles = {'OWNER', 'ACCOUNTANT'};

class SessionState {
  const SessionState({
    required this.token,
    required this.displayName,
    required this.role,
    required this.company,
    required this.epoch,
  });

  final String token;
  final String displayName;
  final String role;
  final String company;
  final int epoch;

  bool get isAuthorizedRole => allowedMobileRoles.contains(role);

  SessionState copyWith({String? company, int? epoch}) {
    return SessionState(
      token: token,
      displayName: displayName,
      role: role,
      company: company ?? this.company,
      epoch: epoch ?? this.epoch,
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

  void switchCompany(String company) {
    final current = state;
    if (current == null || current.company == company) return;
    _epochCounter += 1;
    state = current.copyWith(company: company, epoch: _epochCounter);
  }

  void logout() {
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
  }
}

final sessionProvider =
    NotifierProvider<SessionNotifier, SessionState?>(SessionNotifier.new);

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
