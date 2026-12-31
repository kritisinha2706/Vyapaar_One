import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vyapaar_mobile/api_client.dart';
import 'package:vyapaar_mobile/format.dart';
import 'package:vyapaar_mobile/main.dart';
import 'package:vyapaar_mobile/models.dart';
import 'package:vyapaar_mobile/neon_auth_client.dart';
import 'package:vyapaar_mobile/screens/dealer_screen.dart';
import 'package:vyapaar_mobile/state.dart';

SnapshotMeta _meta({
  String company = 'SS-DEMO',
  bool stale = false,
  bool fixture = true,
}) {
  return SnapshotMeta(
    company: company,
    batch: 'DEMO-001',
    cutoff: '2026-12-23T05:00:00Z',
    date: '2026-12-23',
    stale: stale,
    fixture: fixture,
  );
}

DashboardSummary _summary({
  String company = 'SS-DEMO',
  bool stale = false,
  String sales = '180000.00',
  String purchases = '125000.00',
  String outstanding = '120000.00',
  String overdue = '60000.00',
  String unknownDue = '20000.00',
}) {
  return DashboardSummary(
    meta: _meta(company: company, stale: stale),
    sales: sales,
    purchases: purchases,
    outstanding: outstanding,
    overdue: overdue,
    unknownDue: unknownDue,
  );
}

class FakePilotApiClient implements PilotApiClient {
  FakePilotApiClient({
    this.onDashboard,
    this.onStatus,
    this.onStock,
    this.onBills,
  });

  final Future<DashboardSummary> Function(String token, String company)?
      onDashboard;
  final Future<SyncStatus> Function(String token, String company)? onStatus;
  final Future<StockResponse> Function(
    String token,
    String company,
    String? yard,
    String? sku,
  )? onStock;
  final Future<BillsResponse> Function(
    String token,
    String company,
    String party,
  )? onBills;

  @override
  Future<DashboardSummary> getDashboard({
    required String token,
    required String company,
  }) {
    if (onDashboard != null) return onDashboard!(token, company);
    return Future.value(_summary(company: company));
  }

  @override
  Future<SyncStatus> getSyncStatus({
    required String token,
    required String company,
  }) {
    if (onStatus != null) return onStatus!(token, company);
    return Future.value(
      SyncStatus(meta: _meta(company: company), lastAttempt: 'published'),
    );
  }

  @override
  Future<StockResponse> getStock({
    required String token,
    required String company,
    String? yard,
    String? sku,
  }) {
    if (onStock != null) return onStock!(token, company, yard, sku);
    return Future.value(
      StockResponse(
        meta: _meta(company: company),
        items: const [
          StockPosition(
            yard: 'A',
            sku: 'T12',
            label: 'TMT 12 mm',
            unit: 'kg',
            quantity: '1000',
          ),
          StockPosition(
            yard: 'A',
            sku: 'C50',
            label: 'Cement 50 kg',
            unit: 'bag',
            quantity: '495',
          ),
        ],
      ),
    );
  }

  @override
  Future<BillsResponse> getOpenBills({
    required String token,
    required String company,
    required String party,
  }) {
    if (onBills != null) return onBills!(token, company, party);
    return Future.value(
      BillsResponse(
        meta: _meta(company: company),
        items: const [
          Bill(
            party: 'D01',
            key: '1',
            reference: 'INV-001',
            issued: '2026-10-01',
            due: '2026-11-23',
            open: '60000.00',
          ),
          Bill(
            party: 'D01',
            key: '2',
            reference: 'INV-002',
            issued: '2026-10-01',
            due: '2026-12-23',
            open: '40000.00',
          ),
          Bill(
            party: 'D01',
            key: '3',
            reference: 'INV-003',
            issued: '2026-10-01',
            due: null,
            open: '20000.00',
          ),
        ],
      ),
    );
  }

  @override
  Future<Map<String, dynamic>> submitDispatch({
    required String token,
    required String company,
    required String vehicleNo,
    required String grossKg,
    required String tareKg,
    required List<Map<String, dynamic>> lines,
    String? idempotencyKey,
  }) {
    return Future.value({'id': 'dsp-fake-1', 'vehicleNo': vehicleNo});
  }

  @override
  Future<List<DealerCatalogueItem>> fetchDealerCatalogue({
    required String token,
    required String company,
  }) {
    return Future.value(const [
      DealerCatalogueItem(
        brand: 'Demo Steel',
        grade: 'TMT',
        diameterMm: 12,
        sku: 'T12',
        unit: 'kg',
        rate: '62.00',
      ),
    ]);
  }

  @override
  Future<String> submitDealerOrder({
    required String token,
    required String company,
    required String partyCode,
    required List<Map<String, dynamic>> lines,
    required String shipToAddress,
    required String requestedDate,
    required String freightPayer,
    String godown = 'A',
    String? idempotencyKey,
  }) {
    return Future.value('ORD-FAKE-1');
  }
}

Future<void> _pumpApp(
  WidgetTester tester,
  PilotApiClient fakeClient, {
  bool fixtureAuthEnabled = true,
}) async {
  await tester.pumpWidget(
    ProviderScope(
      overrides: [
        pilotApiClientProvider.overrideWithValue(fakeClient),
        apiBaseUrlProvider.overrideWithValue('http://localhost:3000'),
        fixtureAuthEnabledProvider.overrideWithValue(fixtureAuthEnabled),
      ],
      child: const VyapaarMobileApp(),
    ),
  );
  await tester.pumpAndSettle();
}

Future<void> _signInAsOwner(WidgetTester tester) async {
  final signInButton = find.widgetWithText(FilledButton, 'Sign in');
  await tester.ensureVisible(signInButton);
  await tester.pumpAndSettle();
  await tester.tap(signInButton);
  await tester.pumpAndSettle();
}

void main() {
  test('formatInr formats exact decimal strings without float conversion', () {
    expect(formatInr('120000.00'), '₹1,20,000.00');
    expect(formatInr('60000.00'), '₹60,000.00');
    expect(formatInr('20000.00'), '₹20,000.00');
    expect(formatInr('99999999999999999.99'), '₹99,99,99,99,99,99,99,999.99');
    expect(formatInr('-500.50'), '-₹500.50');
    expect(formatIst('2026-12-23T05:00:00Z'), '23 Dec 2026, 10:30 IST');
  });

  testWidgets('renders M01 fixture totals and Demo data badge', (tester) async {
    await _pumpApp(tester, FakePilotApiClient());
    await _signInAsOwner(tester);

    expect(find.text('Demo data'), findsOneWidget);
    expect(find.text('₹1,20,000.00'), findsOneWidget);
    expect(find.text('₹60,000.00'), findsOneWidget);
    expect(find.text('₹20,000.00'), findsOneWidget);
    expect(find.text('Last sync: 23 Dec 2026, 10:30 IST'), findsOneWidget);
  });

  testWidgets('shows Waiting for first import on NO_SNAPSHOT', (tester) async {
    final client = FakePilotApiClient(
      onDashboard: (_, _) async => throw const PilotApiException(
        code: 'NO_SNAPSHOT',
        message: 'No snapshot published.',
        statusCode: 409,
      ),
      onStatus: (_, _) async => throw const PilotApiException(
        code: 'NO_SNAPSHOT',
        message: 'No snapshot published.',
        statusCode: 409,
      ),
    );

    await _pumpApp(tester, client);
    await _signInAsOwner(tester);

    expect(find.text('Waiting for first import'), findsOneWidget);
  });

  testWidgets('shows Stale chip when snapshot is stale', (tester) async {
    final client = FakePilotApiClient(
      onDashboard: (_, company) async =>
          _summary(company: company, stale: true),
      onStatus: (_, company) async => SyncStatus(
        meta: _meta(company: company, stale: true),
        lastAttempt: 'published',
      ),
    );

    await _pumpApp(tester, client);
    await _signInAsOwner(tester);

    expect(find.text('Stale'), findsOneWidget);
  });

  testWidgets('shows denied state for 403 API error and disallowed role',
      (tester) async {
    final client = FakePilotApiClient(
      onDashboard: (_, _) async => throw const PilotApiException(
        code: 'FORBIDDEN',
        message: 'Not authorized for this company.',
        statusCode: 403,
      ),
      onStatus: (_, _) async => throw const PilotApiException(
        code: 'FORBIDDEN',
        message: 'Not authorized for this company.',
        statusCode: 403,
      ),
    );

    await _pumpApp(tester, client);
    await _signInAsOwner(tester);
    expect(find.text('Access denied'), findsOneWidget);

    // Go back via logout on More tab, then sign in as disabled user.
    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    final logoutButton = find.byKey(const Key('logout-button'));
    await tester.scrollUntilVisible(
      logoutButton,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    await tester.tap(logoutButton);
    await tester.pumpAndSettle();

    final disabledItem = find.text('fixture-disabled');
    await tester.ensureVisible(disabledItem);
    await tester.pumpAndSettle();
    await tester.tap(disabledItem);
    await tester.pumpAndSettle();
    await _signInAsOwner(tester);

    expect(find.text('Role not allowed'), findsOneWidget);
  });

  testWidgets('shows offline error and Could not load bills', (tester) async {
    final offlineClient = FakePilotApiClient(
      onDashboard: (_, _) async => throw const PilotApiException(
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the server. Check your connection.',
      ),
      onBills: (_, _, _) async => throw const PilotApiException(
        code: 'SERVER_ERROR',
        message: 'Failed.',
        statusCode: 500,
      ),
    );

    await _pumpApp(tester, offlineClient);
    await _signInAsOwner(tester);
    expect(find.text('Offline or server unreachable'), findsOneWidget);

    await tester.tap(find.text('Parties'));
    await tester.pumpAndSettle();
    expect(find.text('Could not load bills'), findsOneWidget);
  });

  testWidgets('shows No open bills when bills list is empty', (tester) async {
    final emptyClient = FakePilotApiClient(
      onBills: (_, company, _) async => BillsResponse(
        meta: _meta(company: company),
        items: const [],
      ),
    );
    await _pumpApp(tester, emptyClient);
    await _signInAsOwner(tester);
    await tester.tap(find.text('Parties'));
    await tester.pumpAndSettle();
    expect(find.text('No open bills'), findsOneWidget);
  });

  testWidgets('slow company switch clears previous company figures while loading',
      (tester) async {
    final otherCoCompleter = Completer<DashboardSummary>();
    final otherStatusCompleter = Completer<SyncStatus>();

    final client = FakePilotApiClient(
      onDashboard: (_, company) {
        if (company == 'OTHER-CO') return otherCoCompleter.future;
        return Future.value(_summary(company: 'SS-DEMO'));
      },
      onStatus: (_, company) {
        if (company == 'OTHER-CO') return otherStatusCompleter.future;
        return Future.value(
          SyncStatus(meta: _meta(company: 'SS-DEMO'), lastAttempt: 'published'),
        );
      },
    );

    await _pumpApp(tester, client);
    await _signInAsOwner(tester);
    expect(find.text('₹1,20,000.00'), findsOneWidget);

    // Switch company to OTHER-CO while its request is still in-flight.
    await tester.tap(find.byKey(const Key('company-selector')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('OTHER-CO').last);
    await tester.pump();

    expect(find.text('₹1,20,000.00'), findsNothing);
    expect(find.text('Loading figures...'), findsOneWidget);

    // Complete OTHER-CO response and verify new figures render.
    otherCoCompleter.complete(
      _summary(
        company: 'OTHER-CO',
        outstanding: '45000.00',
        overdue: '5000.00',
        unknownDue: '0.00',
      ),
    );
    otherStatusCompleter.complete(
      SyncStatus(meta: _meta(company: 'OTHER-CO'), lastAttempt: 'published'),
    );
    await tester.pumpAndSettle();

    expect(find.text('₹45,000.00'), findsOneWidget);
    expect(find.text('₹1,20,000.00'), findsNothing);
  });

  testWidgets('logout clears session and cached state back to login',
      (tester) async {
    var dashboardCalls = 0;
    final client = FakePilotApiClient(
      onDashboard: (_, company) async {
        dashboardCalls += 1;
        return _summary(company: company);
      },
    );

    await _pumpApp(tester, client);
    await _signInAsOwner(tester);
    expect(find.text('₹1,20,000.00'), findsOneWidget);
    expect(dashboardCalls, 1);

    await tester.tap(find.text('More'));
    await tester.pumpAndSettle();
    final logoutButton = find.byKey(const Key('logout-button'));
    await tester.scrollUntilVisible(
      logoutButton,
      200,
      scrollable: find.byType(Scrollable).first,
    );
    await tester.pumpAndSettle();
    await tester.tap(logoutButton);
    await tester.pumpAndSettle();

    expect(find.text('Identity'), findsOneWidget);
    expect(find.text('₹1,20,000.00'), findsNothing);

    // Signing in again must fetch fresh data (not reuse cleared cache).
    await _signInAsOwner(tester);
    expect(dashboardCalls, 2);
  });

  testWidgets('switchCompany A -> B -> A increments epoch and refetches',
      (tester) async {
    final dashboardCalls = <String>[];
    final client = FakePilotApiClient(
      onDashboard: (_, company) async {
        dashboardCalls.add(company);
        return _summary(
          company: company,
          outstanding: company == 'OTHER-CO' ? '45000.00' : '120000.00',
        );
      },
    );

    await _pumpApp(tester, client);
    await _signInAsOwner(tester);
    expect(dashboardCalls, ['SS-DEMO']);

    // Switch A -> B
    await tester.tap(find.byKey(const Key('company-selector')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('OTHER-CO').last);
    await tester.pumpAndSettle();
    expect(dashboardCalls, ['SS-DEMO', 'OTHER-CO']);

    // Switch B -> A: must refetch SS-DEMO with a new epoch instead of reusing cache.
    await tester.tap(find.byKey(const Key('company-selector')));
    await tester.pumpAndSettle();
    await tester.tap(find.text('SS-DEMO').last);
    await tester.pumpAndSettle();
    expect(dashboardCalls, ['SS-DEMO', 'OTHER-CO', 'SS-DEMO']);
  });

  group('Issue #10 fixture authentication gating', () {
    test('resolveFixtureAuthEnabled fails closed outside explicit dev mode', () {
      // Default configuration (no AUTH_MODE) -> verified auth.
      expect(
        resolveFixtureAuthEnabled(
          authMode: '',
          isReleaseMode: false,
          isProfileMode: false,
        ),
        isFalse,
      );

      // Explicit development fixture configuration -> enabled.
      expect(
        resolveFixtureAuthEnabled(
          authMode: 'fixture',
          isReleaseMode: false,
          isProfileMode: false,
        ),
        isTrue,
      );

      // Simulated release-mode configuration rejects fixture mode even when requested.
      expect(
        resolveFixtureAuthEnabled(
          authMode: 'fixture',
          isReleaseMode: true,
          isProfileMode: false,
        ),
        isFalse,
      );

      // Simulated profile-mode configuration rejects fixture mode even when requested.
      expect(
        resolveFixtureAuthEnabled(
          authMode: 'fixture',
          isReleaseMode: false,
          isProfileMode: true,
        ),
        isFalse,
      );

      // Unsupported or unknown AUTH_MODE values fail closed to verified auth.
      expect(
        resolveFixtureAuthEnabled(
          authMode: 'demo',
          isReleaseMode: false,
          isProfileMode: false,
        ),
        isFalse,
      );
      expect(
        resolveFixtureAuthEnabled(
          authMode: 'verified',
          isReleaseMode: false,
          isProfileMode: false,
        ),
        isFalse,
      );
    });

    testWidgets(
      'default verified configuration hides fixture controls and keeps verified login visible',
      (tester) async {
        // No fixtureAuthEnabledProvider override: defaults to verified auth.
        await tester.pumpWidget(
          ProviderScope(
            overrides: [
              pilotApiClientProvider.overrideWithValue(FakePilotApiClient()),
              apiBaseUrlProvider.overrideWithValue('http://localhost:3000'),
            ],
            child: const VyapaarMobileApp(),
          ),
        );
        await tester.pumpAndSettle();

        expect(find.byKey(const Key('login-email-field')), findsOneWidget);
        expect(find.byKey(const Key('login-password-field')), findsOneWidget);
        expect(find.byKey(const Key('login-submit-button')), findsOneWidget);
        expect(find.byKey(const Key('go-to-signup-button')), findsOneWidget);

        expect(find.byKey(const Key('demo-mode-expansion')), findsNothing);
        expect(find.byKey(const Key('demo-signin-button')), findsNothing);
        expect(find.text('Demo mode (local fixtures)'), findsNothing);
        expect(find.text('fixture-owner'), findsNothing);
        expect(find.text('SS-DEMO'), findsNothing);
      },
    );

    testWidgets('explicit development fixture mode shows fixture controls', (
      tester,
    ) async {
      await _pumpApp(tester, FakePilotApiClient(), fixtureAuthEnabled: true);

      expect(find.byKey(const Key('demo-mode-expansion')), findsOneWidget);
      expect(find.byKey(const Key('demo-signin-button')), findsOneWidget);
      expect(find.text('Demo mode (local fixtures)'), findsOneWidget);
      expect(find.text('fixture-owner'), findsOneWidget);
    });

    test(
      'disabled fixture signIn cannot establish a session or overwrite verified auth',
      () async {
        final fakeNeon = _FakeNeonAuthClient();
        final container = ProviderContainer(
          overrides: [
            fixtureAuthEnabledProvider.overrideWithValue(false),
            neonAuthClientProvider.overrideWithValue(fakeNeon),
            apiBaseUrlProvider.overrideWithValue('http://localhost:3000'),
          ],
        );
        addTearDown(container.dispose);

        final notifier = container.read(sessionProvider.notifier);

        // Attempt fixture sign-in while disabled -> rejected, session stays null.
        final allowed = notifier.signIn(
          identity: fixtureIdentities.first,
          company: 'SS-DEMO',
        );
        expect(allowed, isFalse);
        expect(container.read(sessionProvider), isNull);

        // Establish a verified Neon Auth session.
        await notifier.signInWithEmail(
          email: 'owner@example.com',
          password: 'synthetic-password',
        );
        final verifiedSession = container.read(sessionProvider);
        expect(verifiedSession, isNotNull);
        expect(verifiedSession!.isNeonAuth, isTrue);
        expect(verifiedSession.token, 'verified-jwt-token');

        // Attempt fixture sign-in again -> rejected, existing session preserved.
        final overwritten = notifier.signIn(
          identity: fixtureIdentities.first,
          company: 'OTHER-CO',
        );
        expect(overwritten, isFalse);
        final currentSession = container.read(sessionProvider);
        expect(currentSession, same(verifiedSession));
        expect(currentSession!.token, 'verified-jwt-token');
        expect(currentSession.isNeonAuth, isTrue);
      },
    );
  });
}

class _FakeNeonAuthClient implements NeonAuthClient {
  @override
  Future<NeonAuthSession> signInWithEmail({
    required String email,
    required String password,
  }) async {
    return NeonAuthSession(
      user: NeonAuthUser(
        id: 'user-1',
        email: email,
        name: 'Verified Owner',
        emailVerified: true,
      ),
      token: 'verified-jwt-token',
      cookie: 'session=synthetic',
    );
  }

  @override
  Future<NeonAuthSession> signUpWithEmail({
    required String name,
    required String email,
    required String password,
  }) {
    throw UnimplementedError();
  }

  @override
  Future<String> fetchJwt({String? cookie}) async => 'verified-jwt-token';

  @override
  Future<void> signOut({String? cookie}) async {}
}
