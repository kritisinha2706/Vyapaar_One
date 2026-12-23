import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  FixtureIdentity _selectedIdentity = fixtureIdentities.first;
  String _selectedCompany = fixtureCompanies.first;

  @override
  Widget build(BuildContext context) {
    final baseUrl = ref.watch(apiBaseUrlProvider);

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
                  Icon(Icons.storefront_rounded, size: 32, color: AppTokens.primary),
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
                'Local pilot fixture sign-in for development and testing.',
                style: TextStyle(color: AppTokens.muted, fontSize: 14),
              ),
              const SizedBox(height: 12),
              const Align(
                alignment: Alignment.centerLeft,
                child: DemoDataBadge(),
              ),
              const SizedBox(height: 24),
              Text(
                'Identity',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              ...fixtureIdentities.map((identity) {
                final selected = identity.token == _selectedIdentity.token;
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
                        color: selected ? const Color(0xFFEBF2FC) : Colors.white,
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
                              crossAxisAlignment: CrossAxisAlignment.start,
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
              const SizedBox(height: 16),
              Text(
                'Company',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: fixtureCompanies.map((company) {
                  final selected = company == _selectedCompany;
                  return ChoiceChip(
                    label: Text(company),
                    selected: selected,
                    onSelected: (_) => setState(() => _selectedCompany = company),
                    showCheckmark: true,
                    selectedColor: const Color(0xFFE3ECFA),
                  );
                }).toList(),
              ),
              const SizedBox(height: 24),
              FilledButton.icon(
                onPressed: () {
                  ref.read(sessionProvider.notifier).signIn(
                        identity: _selectedIdentity,
                        company: _selectedCompany,
                      );
                },
                icon: const Icon(Icons.login_rounded),
                label: const Text('Sign in'),
              ),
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
