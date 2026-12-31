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
    final showFixtureAuth =
        !kReleaseMode && !kProfileMode && ref.watch(fixtureAuthEnabledProvider);

    return Scaffold(
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SizedBox(height: 16),
              const Row(
                children: [
                  Icon(
                    Icons.storefront_rounded,
                    size: 32,
                    color: AppTokens.primary,
                  ),
                  SizedBox(width: 10),
                  Expanded(
                    child: Text(
                      'SS Associate · Vyapaar One',
                      style: TextStyle(
                        fontSize: 22,
                        fontWeight: FontWeight.w700,
                        color: AppTokens.ink,
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              const Text(
                'Sign in with your account to access live business data.',
                style: TextStyle(color: AppTokens.muted, fontSize: 14),
              ),
              const SizedBox(height: 20),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Text(
                        'Email Sign In',
                        style: Theme.of(context).textTheme.titleMedium,
                      ),
                      const SizedBox(height: 14),
                      TextField(
                        key: const Key('login-email-field'),
                        controller: _emailController,
                        enabled: !_submitting,
                        keyboardType: TextInputType.emailAddress,
                        textInputAction: TextInputAction.next,
                        autofillHints: const [AutofillHints.email],
                        decoration: const InputDecoration(
                          labelText: 'Email',
                          hintText: 'you@company.com',
                          prefixIcon: Icon(Icons.email_outlined),
                        ),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        key: const Key('login-password-field'),
                        controller: _passwordController,
                        enabled: !_submitting,
                        obscureText: _obscurePassword,
                        textInputAction: TextInputAction.done,
                        autofillHints: const [AutofillHints.password],
                        onSubmitted: (_) => _handleSignIn(),
                        decoration: InputDecoration(
                          labelText: 'Password',
                          prefixIcon: const Icon(Icons.lock_outline_rounded),
                          suffixIcon: IconButton(
                            onPressed: _submitting
                                ? null
                                : () => setState(
                                      () =>
                                          _obscurePassword = !_obscurePassword,
                                    ),
                            tooltip: _obscurePassword
                                ? 'Show password'
                                : 'Hide password',
                            icon: Icon(
                              _obscurePassword
                                  ? Icons.visibility_outlined
                                  : Icons.visibility_off_outlined,
                            ),
                          ),
                        ),
                      ),
                      if (_errorMessage != null) ...[
                        const SizedBox(height: 12),
                        StatusBanner(
                          icon: Icons.error_outline_rounded,
                          label: _errorMessage!,
                          color: AppTokens.error,
                          backgroundColor: const Color(0xFFFEECEE),
                        ),
                      ],
                      const SizedBox(height: 16),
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
                            : const Text('Sign In'),
                      ),
                      const SizedBox(height: 8),
                      TextButton(
                        key: const Key('go-to-signup-button'),
                        onPressed:
                            _submitting ? null : () => context.go('/signup'),
                        child: const Text('Create an account'),
                      ),
                    ],
                  ),
                ),
              ),
              if (showFixtureAuth) ...[
                const SizedBox(height: 16),
                Card(
                  clipBehavior: Clip.antiAlias,
                  child: ExpansionTile(
                    key: const Key('demo-mode-expansion'),
                    initiallyExpanded: !kReleaseMode,
                    tilePadding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 4,
                    ),
                    childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    title: const Text(
                      'Demo mode (local fixtures)',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: AppTokens.ink,
                      ),
                    ),
                    subtitle: const Padding(
                      padding: EdgeInsets.only(top: 6),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: DemoDataBadge(),
                      ),
                    ),
                    children: [
                      const SizedBox(height: 8),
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
                              if (identity.token == 'fixture-other-owner') {
                                _selectedCompany = 'OTHER-CO';
                              } else if (identity.token == 'fixture-owner' ||
                                  identity.token == 'fixture-accountant') {
                                _selectedCompany = 'SS-DEMO';
                              }
                            }),
                            child: Container(
                              constraints: const BoxConstraints(
                                minHeight: AppTokens.minTouchTarget,
                              ),
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 12,
                              ),
                              decoration: BoxDecoration(
                                color: selected
                                    ? const Color(0xFFEBF2FC)
                                    : Colors.white,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(
                                  color: selected
                                      ? AppTokens.primary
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
                                        ? AppTokens.primary
                                        : AppTokens.muted,
                                  ),
                                  const SizedBox(width: 12),
                                  Expanded(
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          identity.token,
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                            color: AppTokens.ink,
                                          ),
                                        ),
                                        const SizedBox(height: 2),
                                        Text(
                                          '${identity.role} · ${identity.description}',
                                          style: const TextStyle(
                                            fontSize: 12,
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
                      const SizedBox(height: 12),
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
                              onSelected: (_) =>
                                  setState(() => _selectedCompany = company),
                              showCheckmark: true,
                              selectedColor: const Color(0xFFE3ECFA),
                            );
                          }).toList(),
                        ),
                      ),
                      const SizedBox(height: 16),
                      SizedBox(
                        width: double.infinity,
                        child: FilledButton.icon(
                          key: const Key('demo-signin-button'),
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
              const SizedBox(height: 12),
              Text(
                'API: $baseUrl',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 12, color: AppTokens.muted),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
