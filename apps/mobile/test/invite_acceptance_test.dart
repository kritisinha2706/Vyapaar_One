import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vyapaar_mobile/api_client.dart';
import 'package:vyapaar_mobile/models.dart';
import 'package:vyapaar_mobile/neon_auth_client.dart';
import 'package:vyapaar_mobile/router.dart';
import 'package:vyapaar_mobile/screens/denied_screen.dart';
import 'package:vyapaar_mobile/screens/signup_screen.dart';
import 'package:vyapaar_mobile/screens/team_screen.dart';
import 'package:vyapaar_mobile/state.dart';

class _FakeNeonAuthClient implements NeonAuthClient {
  @override
  Future<NeonAuthSession> signUpWithEmail({
    required String name,
    required String email,
    required String password,
  }) async {
    return NeonAuthSession(
      token: 'new-user-jwt',
      cookie: 'session=abc',
      user: NeonAuthUser(
        id: 'u-new',
        email: email,
        name: name,
        emailVerified: true,
      ),
    );
  }

  @override
  Future<NeonAuthSession> signInWithEmail({
    required String email,
    required String password,
  }) async {
    return NeonAuthSession(
      token: 'new-user-jwt',
      cookie: 'session=abc',
      user: NeonAuthUser(
        id: 'u-new',
        email: email,
        name: 'Dealer User',
        emailVerified: true,
      ),
    );
  }

  @override
  Future<String> fetchJwt({String? cookie}) async => 'new-user-jwt';

  @override
  Future<void> signOut({String? cookie}) async {}
}

class _FakeVyapaarClient implements VyapaarApiClient {
  String? lastAcceptedInviteToken;
  Object? nextAcceptError;
  Map<String, dynamic> createInviteResponse = {
    'invite': {
      'id': 'inv-1',
      'partyCode': 'D01',
      'status': 'PENDING',
      'token': 'one-time-invite-xyz',
    },
  };
  Map<String, dynamic>? lastCreateInviteBody;

  @override
  Future<Map<String, dynamic>> acceptDealerInvite({
    required String token,
    required String inviteToken,
  }) async {
    lastAcceptedInviteToken = inviteToken;
    if (nextAcceptError != null) {
      throw nextAcceptError!;
    }
    return {
      'binding': {
        'companyId': 'c1',
        'subject': 'u-new',
        'partyCode': 'D01',
        'active': true,
      },
    };
  }

  @override
  Future<Map<String, dynamic>> createDealerInvite({
    required String token,
    required String company,
    required String partyCode,
    String? subject,
    String? idempotencyKey,
  }) async {
    lastCreateInviteBody = {
      'partyCode': partyCode,
      'subject': ?subject,
    };
    return createInviteResponse;
  }

  @override
  Future<Map<String, dynamic>> getDealerCatalogueRaw({
    required String token,
    required String company,
  }) async {
    return {'partyCode': 'D01', 'items': <dynamic>[]};
  }

  @override
  Future<Map<String, dynamic>> listMemberships({
    required String token,
    required String company,
    String? role,
    bool? active,
  }) async {
    return {'items': <dynamic>[]};
  }

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class _AdminSession extends SessionNotifier {
  @override
  SessionState? build() => const SessionState(
        token: 'admin-jwt',
        displayName: 'Admin User',
        role: 'ADMIN',
        company: 'VYAPAAR-01',
        epoch: 1,
      );
}

void main() {
  testWidgets('Signup alone grants no access and lands on DeniedScreen',
      (tester) async {
    final fakeAuth = _FakeNeonAuthClient();
    final fakeApi = _FakeVyapaarClient();

    final container = ProviderContainer(
      overrides: [
        neonAuthClientProvider.overrideWithValue(fakeAuth),
        pilotApiClientProvider.overrideWithValue(fakeApi),
        roleResolverProvider.overrideWithValue(
          ({required baseUrl, required token, required company}) async =>
              'NONE',
        ),
      ],
    );
    addTearDown(container.dispose);

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: container.read(routerProvider),
        ),
      ),
    );
    await tester.pumpAndSettle();

    container.read(routerProvider).go('/signup');
    await tester.pumpAndSettle();
    expect(find.byType(SignupScreen), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('signup-name-field')),
      'New Dealer',
    );
    await tester.enterText(
      find.byKey(const Key('signup-email-field')),
      'dealer@example.com',
    );
    await tester.enterText(
      find.byKey(const Key('signup-password-field')),
      'password123',
    );
    await tester.enterText(
      find.byKey(const Key('signup-confirm-password-field')),
      'password123',
    );
    await tester.ensureVisible(find.byKey(const Key('signup-submit-button')));
    await tester.tap(find.byKey(const Key('signup-submit-button')));
    await tester.pumpAndSettle();

    expect(find.byType(DeniedScreen), findsOneWidget);
    expect(container.read(sessionProvider)?.role, 'NONE');
    expect(find.byKey(const Key('invite-code-field')), findsOneWidget);
  });

  testWidgets(
      'Entering valid invite code calls accept, refreshes role to DEALER, and navigates to /dealer',
      (tester) async {
    final fakeAuth = _FakeNeonAuthClient();
    final fakeApi = _FakeVyapaarClient();
    var currentRole = 'NONE';

    final container = ProviderContainer(
      overrides: [
        neonAuthClientProvider.overrideWithValue(fakeAuth),
        pilotApiClientProvider.overrideWithValue(fakeApi),
        roleResolverProvider.overrideWithValue(
          ({required baseUrl, required token, required company}) async =>
              currentRole,
        ),
      ],
    );
    addTearDown(container.dispose);

    await container.read(sessionProvider.notifier).signInWithEmail(
          email: 'dealer@example.com',
          password: 'password123',
        );

    // Pretend signInWithEmail gave NONE; on accept, backend grants DEALER.
    // Override signInWithEmail behavior via _FakeNeonAuthClient? It already returns token.
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: container.read(routerProvider),
        ),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byType(DeniedScreen), findsOneWidget);
    currentRole = 'DEALER';

    await tester.enterText(
      find.byKey(const Key('invite-code-field')),
      'valid-invite-code',
    );
    await tester.tap(find.byKey(const Key('accept-invite-button')));
    await tester.pumpAndSettle();

    expect(fakeApi.lastAcceptedInviteToken, 'valid-invite-code');
    expect(container.read(sessionProvider)?.role, 'DEALER');
    expect(find.byType(DeniedScreen), findsNothing);
    expect(find.text('Dealer'), findsWidgets);
  });

  testWidgets(
      'DeniedScreen shows clear messages for invalid, expired, revoked, already-used, and retry after refresh failure',
      (tester) async {
    final fakeAuth = _FakeNeonAuthClient();
    final fakeApi = _FakeVyapaarClient();
    var failRoleRefresh = false;
    var currentRole = 'NONE';

    final container = ProviderContainer(
      overrides: [
        neonAuthClientProvider.overrideWithValue(fakeAuth),
        pilotApiClientProvider.overrideWithValue(fakeApi),
        roleResolverProvider.overrideWithValue(
          ({required baseUrl, required token, required company}) async {
            if (failRoleRefresh) {
              throw const NeonAuthException(
                message: 'Temporary network error.',
                code: 'NETWORK_ERROR',
              );
            }
            return currentRole;
          },
        ),
      ],
    );
    addTearDown(container.dispose);

    await container.read(sessionProvider.notifier).signUpWithEmail(
          name: 'New Dealer',
          email: 'dealer@example.com',
          password: 'password123',
        );

    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: MaterialApp.router(
          routerConfig: container.read(routerProvider),
        ),
      ),
    );
    await tester.pumpAndSettle();

    Future<void> submitAndExpect(
      String code,
      String apiErrorCode,
      String expectedSnippet,
    ) async {
      fakeApi.nextAcceptError = PilotApiException(
        code: apiErrorCode,
        message: 'raw',
        statusCode: 400,
      );
      await tester.enterText(find.byKey(const Key('invite-code-field')), code);
      await tester.tap(find.byKey(const Key('accept-invite-button')));
      await tester.pumpAndSettle();
      expect(find.textContaining(expectedSnippet), findsOneWidget);
    }

    await submitAndExpect('bad', 'NOT_FOUND', 'Invalid invitation code');
    await submitAndExpect('exp', 'INVITE_EXPIRED', 'expired');
    await submitAndExpect('rev', 'INVITE_REVOKED', 'revoked');
    await submitAndExpect('used', 'INVITE_USED', 'already been used');

    // Accept succeeds, but /v1/me refresh fails -> user can retry with same code.
    fakeApi.nextAcceptError = null;
    failRoleRefresh = true;
    await tester.enterText(
      find.byKey(const Key('invite-code-field')),
      'good-code',
    );
    await tester.tap(find.byKey(const Key('accept-invite-button')));
    await tester.pumpAndSettle();
    expect(find.textContaining('role refresh failed'), findsOneWidget);
    expect(container.read(sessionProvider)?.role, 'NONE');

    // Retry succeeds cleanly.
    failRoleRefresh = false;
    currentRole = 'DEALER';
    await tester.tap(find.byKey(const Key('accept-invite-button')));
    await tester.pumpAndSettle();
    expect(container.read(sessionProvider)?.role, 'DEALER');
    expect(find.byType(DeniedScreen), findsNothing);
  });

  testWidgets(
      'TeamScreen allows admin to create dealer invite and copy one-time code',
      (tester) async {
    final fakeApi = _FakeVyapaarClient();
    String? copiedText;
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
      SystemChannels.platform,
      (call) async {
        if (call.method == 'Clipboard.setData') {
          copiedText = (call.arguments as Map)['text'] as String?;
        }
        return null;
      },
    );
    addTearDown(() {
      tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(
        SystemChannels.platform,
        null,
      );
    });

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          sessionProvider.overrideWith(_AdminSession.new),
          pilotApiClientProvider.overrideWithValue(fakeApi),
        ],
        child: const MaterialApp(home: TeamScreen()),
      ),
    );
    await tester.pumpAndSettle();

    await tester.tap(find.byKey(const Key('invite-dealer-button')));
    await tester.pumpAndSettle();

    // Fill dealer party code in the action sheet
    final textFields = find.byType(TextField);
    await tester.enterText(textFields.first, 'D01');
    await tester.tap(find.text('Create invite'));
    await tester.pumpAndSettle();

    expect(fakeApi.lastCreateInviteBody, {'partyCode': 'D01'});
    expect(find.byKey(const Key('created-invite-code')), findsOneWidget);
    expect(find.text('one-time-invite-xyz'), findsOneWidget);

    await tester.tap(find.byKey(const Key('copy-invite-code-button')));
    await tester.pumpAndSettle();
    expect(copiedText, 'one-time-invite-xyz');
  });
}
