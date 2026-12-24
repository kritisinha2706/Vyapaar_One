import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../state.dart';
import '../theme.dart';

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
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.block_rounded,
                  size: 56,
                  color: AppTokens.error,
                ),
                const SizedBox(height: 16),
                Text(
                  'Role not allowed',
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                        color: AppTokens.error,
                      ),
                ),
                const SizedBox(height: 8),
                Text(
                  session == null
                      ? 'You do not have access to this workspace.'
                      : '${session.displayName} (${session.role}) is not authorized to open the Owner pilot app. Only OWNER and ACCOUNTANT roles are permitted.',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: AppTokens.muted, fontSize: 14),
                ),
                const SizedBox(height: 24),
                FilledButton.icon(
                  onPressed: () => ref.read(sessionProvider.notifier).logout(),
                  icon: const Icon(Icons.logout_rounded),
                  label: const Text('Sign out'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
