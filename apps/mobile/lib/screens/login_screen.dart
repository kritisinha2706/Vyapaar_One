import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final TextEditingController _emailController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();

  bool _obscurePassword = true;
  bool _submitting = false;
  String? _errorMessage;

  FixtureIdentity _selectedIdentity = fixtureIdentities.first;
  String _selectedCompany = fixtureCompanies.first;

  @override
  void dispose() {
    _emailController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  String _formatAuthError(Object error) {
    final text = error.toString().trim();
    if (text.isEmpty) {
      return 'Sign in failed. Please check your credentials and try again.';
    }
    return text.replaceFirst(RegExp(r'^(Exception|NeonAuthException):\s*'), '');
  }

  Future<void> _handleSignIn() async {
    if (_submitting) return;

    final email = _emailController.text.trim();
    final password = _passwordController.text;

    if (email.isEmpty ||
        !RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) {
      setState(() {
        _errorMessage = 'Enter a valid email address.';
      });
      return;
    }

    if (password.isEmpty) {
      setState(() {
        _errorMessage = 'Enter your password.';
      });
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _errorMessage = null;
    });

    try {
      await ref.read(sessionProvider.notifier).signInWithEmail(
            email: email,
            password: password,
          );
      if (!mounted) return;
      setState(() {
        _submitting = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _errorMessage = _formatAuthError(error);
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final baseUrl = ref.watch(apiBaseUrlProvider);

    return Scaffold(
      backgroundColor: AppTokens.darkEmerald,
      body: SafeArea(
        bottom: false,
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              // A03 Dark Emerald Header
              Stack(
                children: [
                  Positioned(
                    right: -12,
                    top: 12,
                    child: IgnorePointer(
                      child: Container(
                        width: 140,
                        height: 140,
                        decoration: BoxDecoration(
                          borderRadius: BorderRadius.circular(20),
                          border: Border.all(
                            color: AppTokens.accentLime.withValues(alpha: 0.14),
                            width: 1.5,
                          ),
                        ),
                        child: CustomPaint(painter: _HeaderGridPainter()),
                      ),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 24, 22, 28),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            const VyaparLogoMark(
                              size: 40,
                              backgroundColor: AppTokens.primaryEmerald,
                              borderRadius: 11,
                            ),
                            const SizedBox(width: 12),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'VyapaarOne',
                                  style: TextStyle(
                                    color: AppTokens.accentLime,
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    letterSpacing: 0.2,
                                  ),
                                ),
                                Text(
                                  _selectedCompany,
                                  style: const TextStyle(
                                    color: Colors.white,
                                    fontSize: 16,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                        const SizedBox(height: 22),
                        const Text(
                          'Sign in to workspace',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 26,
                            fontWeight: FontWeight.w800,
                            letterSpacing: -0.5,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Access live stock, dispatches, credit ledgers & TallyPrime sync.',
                          style: TextStyle(
                            color: AppTokens.softMint.withValues(alpha: 0.85),
                            fontSize: 13.5,
                            height: 1.4,
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),

              // White Rounded Form Sheet
              Container(
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
                ),
                padding: const EdgeInsets.fromLTRB(22, 28, 22, 28),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Email Address',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppTokens.ink,
                      ),
                    ),
                    const SizedBox(height: 6),
                    TextField(
                      key: const Key('login-email-field'),
                      controller: _emailController,
                      enabled: !_submitting,
                      keyboardType: TextInputType.emailAddress,
                      textInputAction: TextInputAction.next,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(
                        hintText: 'you@company.com',
                        prefixIcon: Icon(
                          Icons.mail_outline_rounded,
                          color: AppTokens.muted,
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Password',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w600,
                        color: AppTokens.ink,
                      ),
                    ),
                    const SizedBox(height: 6),
                    TextField(
                      key: const Key('login-password-field'),
                      controller: _passwordController,
                      enabled: !_submitting,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      autofillHints: const [AutofillHints.password],
                      onSubmitted: (_) => _handleSignIn(),
                      decoration: InputDecoration(
                        hintText: 'Enter your password',
                        prefixIcon: const Icon(
                          Icons.lock_outline_rounded,
                          color: AppTokens.muted,
                        ),
                        suffixIcon: IconButton(
                          onPressed: _submitting
                              ? null
                              : () => setState(
                                    () => _obscurePassword = !_obscurePassword,
                                  ),
                          tooltip: _obscurePassword
                              ? 'Show password'
                              : 'Hide password',
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                            color: AppTokens.muted,
                          ),
                        ),
                      ),
                    ),
                    if (_errorMessage != null) ...[
                      const SizedBox(height: 14),
                      StatusBanner(
                        icon: Icons.error_outline_rounded,
                        label: _errorMessage!,
                        color: AppTokens.error,
                        backgroundColor: AppTokens.errorTint,
                      ),
                    ],
                    const SizedBox(height: 22),
                    FilledButton(
                      key: const Key('login-submit-button'),
                      onPressed: _submitting ? null : _handleSignIn,
                      child: _submitting
                          ? const SizedBox(
                              width: 20,
                              height: 20,
                              child: CircularProgressIndicator(
                                strokeWidth: 2.2,
                                color: Colors.white,
                              ),
                            )
                          : const Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                Text('Sign In'),
                                SizedBox(width: 8),
                                Icon(Icons.arrow_forward_rounded, size: 18),
                              ],
                            ),
                    ),
                    if (!kReleaseMode) ...[
                      const SizedBox(height: 22),
                      Card(
                        color: AppTokens.surface,
                        clipBehavior: Clip.antiAlias,
                        child: ExpansionTile(
                          key: const Key('inproduction-mode-expansion'),
                          initiallyExpanded: true,
                          tilePadding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 2,
                          ),
                          childrenPadding:
                              const EdgeInsets.fromLTRB(14, 0, 14, 14),
                          title: const Text(
                            'In production mode (local fixtures)',
                            style: TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w700,
                              color: AppTokens.ink,
                            ),
                          ),
                          children: [
                            const SizedBox(height: 6),
                            Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                'Identity',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            const SizedBox(height: 8),
                            ...fixtureIdentities.map((identity) {
                              final selected =
                                  identity.token == _selectedIdentity.token;
                              return Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: InkWell(
                                  borderRadius: BorderRadius.circular(12),
                                  onTap: () => setState(() {
                                    _selectedIdentity = identity;
                                    if (identity.token ==
                                        'fixture-other-owner') {
                                      _selectedCompany = 'MERIDIAN-02';
                                    } else if (identity.token ==
                                            'fixture-owner' ||
                                        identity.token ==
                                            'fixture-accountant') {
                                      _selectedCompany = 'VYAPAAR-01';
                                    }
                                  }),
                                  child: Container(
                                    constraints: const BoxConstraints(
                                      minHeight: AppTokens.minTouchTarget,
                                    ),
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 12,
                                      vertical: 10,
                                    ),
                                    decoration: BoxDecoration(
                                      color: selected
                                          ? AppTokens.softMint
                                          : Colors.white,
                                      borderRadius: BorderRadius.circular(12),
                                      border: Border.all(
                                        color: selected
                                            ? AppTokens.primaryEmerald
                                            : AppTokens.cardBorder,
                                        width: selected ? 1.5 : 1,
                                      ),
                                    ),
                                    child: Row(
                                      children: [
                                        Icon(
                                          selected
                                              ? Icons.radio_button_checked
                                              : Icons.radio_button_off,
                                          color: selected
                                              ? AppTokens.primaryEmerald
                                              : AppTokens.muted,
                                          size: 20,
                                        ),
                                        const SizedBox(width: 10),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                identity.token,
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.w700,
                                                  fontSize: 13,
                                                  color: AppTokens.ink,
                                                ),
                                              ),
                                              const SizedBox(height: 1),
                                              Text(
                                                '${identity.role} · ${identity.description}',
                                                style: const TextStyle(
                                                  fontSize: 11.5,
                                                  color: AppTokens.muted,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              );
                            }),
                            const SizedBox(height: 8),
                            Align(
                              alignment: Alignment.centerLeft,
                              child: Text(
                                'Company',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                            ),
                            const SizedBox(height: 8),
                            Align(
                              alignment: Alignment.centerLeft,
                              child: Wrap(
                                spacing: 8,
                                runSpacing: 8,
                                children: fixtureCompanies.map((company) {
                                  final selected = company == _selectedCompany;
                                  return ChoiceChip(
                                    label: Text(company),
                                    selected: selected,
                                    onSelected: (_) => setState(
                                        () => _selectedCompany = company),
                                    showCheckmark: true,
                                    selectedColor: AppTokens.primaryEmerald,
                                    labelStyle: TextStyle(
                                      color: selected
                                          ? Colors.white
                                          : AppTokens.ink,
                                      fontWeight: FontWeight.w600,
                                    ),
                                  );
                                }).toList(),
                              ),
                            ),
                            const SizedBox(height: 14),
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                key: const Key('inproduction-signin-button'),
                                onPressed: () {
                                  ref.read(sessionProvider.notifier).signIn(
                                        identity: _selectedIdentity,
                                        company: _selectedCompany,
                                      );
                                },
                                icon: const Icon(Icons.login_rounded),
                                label: const Text('Sign in'),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                    const SizedBox(height: 22),
                    Container(
                      height: 1,
                      color: AppTokens.cardBorder,
                    ),
                    const SizedBox(height: 16),
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 14,
                        vertical: 12,
                      ),
                      decoration: BoxDecoration(
                        color: AppTokens.surfaceSecondary,
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: const Row(
                        children: [
                          Icon(
                            Icons.verified_user_outlined,
                            size: 18,
                            color: AppTokens.primaryEmerald,
                          ),
                          SizedBox(width: 10),
                          Expanded(
                            child: Text(
                              'Role-protected company access',
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                color: AppTokens.ink,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 8),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        const Text(
                          'New dealer or team member?',
                          style: TextStyle(
                            fontSize: 13,
                            color: AppTokens.muted,
                          ),
                        ),
                        TextButton(
                          key: const Key('go-to-signup-button'),
                          onPressed:
                              _submitting ? null : () => context.go('/signup'),
                          child: const Text('Create account'),
                        ),
                      ],
                    ),
                    Text(
                      'API: $baseUrl',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 11,
                        color: AppTokens.muted,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _HeaderGridPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final p = Paint()
      ..color = AppTokens.accentLime.withValues(alpha: 0.14)
      ..strokeWidth = 1;
    canvas.drawLine(Offset(size.width / 2, 0), Offset(size.width / 2, size.height), p);
    canvas.drawLine(Offset(0, size.height / 2), Offset(size.width, size.height / 2), p);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
