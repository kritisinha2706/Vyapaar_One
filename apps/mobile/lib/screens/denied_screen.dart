import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class DeniedScreen extends ConsumerWidget {
  const DeniedScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Access denied')),
      body: SafeArea(
        child: Center(
          child: Padding(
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
