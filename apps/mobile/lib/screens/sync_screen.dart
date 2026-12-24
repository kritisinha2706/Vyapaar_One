import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../format.dart';
import '../state.dart';
import '../theme.dart';
import '../widgets.dart';

class SyncScreen extends ConsumerWidget {
  const SyncScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    if (session == null) return const SizedBox.shrink();

    final scope = (
      epoch: session.epoch,
      token: session.token,
      company: session.company,
    );
    final statusAsync = ref.watch(syncStatusProvider(scope));
    final attemptsAsync = ref.watch(syncAttemptsProvider(scope));

    return Scaffold(
      appBar: AppBar(title: const Text('Sync status')),
      body: SafeArea(
        child: RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(syncStatusProvider(scope));
            ref.invalidate(syncAttemptsProvider(scope));
            await Future.wait([
              ref
                  .read(syncStatusProvider(scope).future)
                  .then<void>((_) {}, onError: (_) {}),
              ref
                  .read(syncAttemptsProvider(scope).future)
                  .then<void>((_) {}, onError: (_) {}),
            ]);
          },
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              statusAsync.when(
                skipLoadingOnReload: false,
                skipLoadingOnRefresh: false,
                loading: () => const Card(
                  child: Padding(
                    padding: EdgeInsets.all(20),
                    child: Center(child: CircularProgressIndicator()),
                  ),
                ),
                error: (error, _) => Card(
                  child: ApiErrorView(
                    error: error,
                    fallbackTitle: 'Could not load sync status',
                    onRetry: () => ref.invalidate(syncStatusProvider(scope)),
                  ),
                ),
                data: (status) => Card(
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Company ${status.meta.company}',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 16,
                                  color: AppTokens.ink,
                                ),
                              ),
                            ),
                            if (status.meta.fixture) const DemoDataBadge(),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          'Last attempt: ${status.lastAttempt}',
                          style: const TextStyle(color: AppTokens.muted),
                        ),
                        Text(
                          'Cutoff: ${formatIst(status.meta.cutoff)}',
                          style: const TextStyle(color: AppTokens.muted),
                        ),
                        if (status.meta.stale) ...[
                          const SizedBox(height: 8),
                          const StatusBanner(
                            icon: Icons.warning_amber_rounded,
                            label: 'Published snapshot is stale.',
                            color: AppTokens.warning,
                            backgroundColor: Color(0xFFFEF3C7),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ),
              const SizedBox(height: 16),
              Text(
                'Recent attempts',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 8),
              attemptsAsync.when(
                skipLoadingOnReload: false,
                skipLoadingOnRefresh: false,
                loading: () => const Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: CircularProgressIndicator(),
                  ),
                ),
                error: (error, _) => ApiErrorView(
                  error: error,
                  fallbackTitle: 'Could not load sync attempts',
                  onRetry: () => ref.invalidate(syncAttemptsProvider(scope)),
                ),
                data: (res) {
                  if (res.items.isEmpty) {
                    return const Card(
                      child: Padding(
                        padding: EdgeInsets.all(20),
                        child: Text(
                          'No sync attempts recorded yet.',
                          textAlign: TextAlign.center,
                          style: TextStyle(color: AppTokens.muted),
                        ),
                      ),
                    );
                  }

                  return Column(
                    children: res.items.map((attempt) {
                      final status = attempt.status ?? 'unknown';
                      final isError = status.toLowerCase().contains('fail') ||
                          (attempt.error != null && attempt.error!.isNotEmpty);
                      return Padding(
                        padding: const EdgeInsets.only(bottom: 10),
                        child: Card(
                          child: ListTile(
                            leading: Icon(
                              isError
                                  ? Icons.error_outline_rounded
                                  : Icons.sync_rounded,
                              color: isError ? AppTokens.error : AppTokens.primary,
                            ),
                            title: Text(
                              attempt.batch ?? attempt.id ?? 'Sync attempt',
                              style: const TextStyle(fontWeight: FontWeight.w600),
                            ),
                            subtitle: Text(
                              [
                                status,
                                if (attempt.startedAt != null)
                                  formatIst(attempt.startedAt!),
                                if (attempt.error != null &&
                                    attempt.error!.isNotEmpty)
                                  attempt.error!,
                              ].join(' · '),
                              style: const TextStyle(fontSize: 12),
                            ),
                          ),
                        ),
                      );
                    }).toList(),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }
}
