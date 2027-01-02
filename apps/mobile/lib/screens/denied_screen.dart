import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../models.dart';
import '../neon_auth_client.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class DeniedScreen extends ConsumerStatefulWidget {
  const DeniedScreen({super.key});

  @override
  ConsumerState<DeniedScreen> createState() => _DeniedScreenState();
}

class _DeniedScreenState extends ConsumerState<DeniedScreen> {
  final TextEditingController _codeController = TextEditingController();
  bool _submitting = false;
  String? _errorMessage;

  @override
  void dispose() {
    _codeController.dispose();
    super.dispose();
  }

  String _formatAcceptError(Object error) {
    if (error is PilotApiException) {
      return switch (error.code) {
        'NOT_FOUND' || 'INVALID_INPUT' =>
          'Invalid invitation code. Please check the code and try again.',
        'INVITE_EXPIRED' =>
          'This invitation code has expired. Ask your admin for a new invite.',
        'INVITE_REVOKED' =>
          'This invitation has been revoked. Ask your admin for a new invite.',
        'INVITE_USED' || 'CONFLICT' =>
          'This invitation code has already been used or your account is linked to another party.',
        'FORBIDDEN' => 'This account cannot accept the invitation.',
        _ => error.message,
      };
    }
    if (error is NeonAuthException) {
      return 'Invite accepted, but role refresh failed: ${error.message} Tap Accept invite to retry.';
    }
    return 'Could not accept invitation. Please try again.';
  }

  Future<void> _submitInvite() async {
    if (_submitting) return;
    final code = _codeController.text.trim();
    if (code.isEmpty) {
      setState(() {
        _errorMessage = 'Enter your invite code.';
      });
      return;
    }

    FocusScope.of(context).unfocus();
    setState(() {
      _submitting = true;
      _errorMessage = null;
    });

    try {
      await ref.read(sessionProvider.notifier).acceptDealerInvite(code);
      if (!mounted) return;
      setState(() {
        _submitting = false;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _errorMessage = _formatAcceptError(error);
        _submitting = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionProvider);
    final canEnterInvite = session != null && session.role == 'NONE';

    return Scaffold(
      appBar: AppBar(title: const Text('Access denied')),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.all(24),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Container(
                      width: 60,
                      height: 60,
                      decoration: BoxDecoration(
                        color: AppTokens.errorTint,
                        borderRadius: BorderRadius.circular(18),
                      ),
                      child: const Icon(
                        Icons.block_rounded,
                        size: 32,
                        color: AppTokens.error,
                      ),
                    ),
                    const SizedBox(height: 16),
                    const PillBadge(
                      label: 'Restricted Role',
                      color: AppTokens.error,
                      backgroundColor: AppTokens.errorTint,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'Role not allowed',
                      style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                            color: AppTokens.ink,
                          ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      session == null
                          ? 'You do not have access to this workspace.'
                          : '${session.displayName} (${session.role}) does not have an allowed role for this workspace. Contact your admin to request access.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: AppTokens.muted, fontSize: 14),
                    ),
                    if (canEnterInvite) ...[
                      const SizedBox(height: 24),
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              Text(
                                'Have a dealer invite code?',
                                style: Theme.of(context).textTheme.titleMedium,
                              ),
                              const SizedBox(height: 6),
                              const Text(
                                'Enter the invite code from your admin to activate dealer access.',
                                style: TextStyle(
                                  color: AppTokens.muted,
                                  fontSize: 13,
                                ),
                              ),
                              const SizedBox(height: 12),
                              TextField(
                                key: const Key('invite-code-field'),
                                controller: _codeController,
                                enabled: !_submitting,
                                autocorrect: false,
                                enableSuggestions: false,
                                textInputAction: TextInputAction.done,
                                onSubmitted: (_) => _submitInvite(),
                                decoration: const InputDecoration(
                                  labelText: 'Invite code',
                                  hintText: 'Paste invitation code',
                                ),
                              ),
                              if (_errorMessage != null) ...[
                                const SizedBox(height: 10),
                                Text(
                                  _errorMessage!,
                                  key: const Key('invite-error-text'),
                                  style: const TextStyle(
                                    color: AppTokens.error,
                                    fontSize: 13,
                                    fontWeight: FontWeight.w500,
                                  ),
                                ),
                              ],
                              const SizedBox(height: 14),
                              FilledButton(
                                key: const Key('accept-invite-button'),
                                onPressed:
                                    _submitting ? null : _submitInvite,
                                child: _submitting
                                    ? const SizedBox(
                                        width: 18,
                                        height: 18,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2,
                                          color: Colors.white,
                                        ),
                                      )
                                    : const Text('Accept invite'),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                    const SizedBox(height: 24),
                    SizedBox(
                      width: double.infinity,
                      child: FilledButton.icon(
                        onPressed: () =>
                            ref.read(sessionProvider.notifier).logout(),
                        icon: const Icon(Icons.logout_rounded),
                        label: const Text('Sign out'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
