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
          color: AppTokens.primaryEmerald,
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
                loading: () => Container(
                  padding: const EdgeInsets.all(28),
                  decoration: BoxDecoration(
                    color: AppTokens.darkEmerald,
                    borderRadius: BorderRadius.circular(AppTokens.heroRadius),
                  ),
                  child: const Center(
                    child: CircularProgressIndicator(color: AppTokens.accentLime),
                  ),
                ),
                error: (error, _) => Card(
                  child: ApiErrorView(
                    error: error,
                    fallbackTitle: 'Could not load sync status',
                    onRetry: () => ref.invalidate(syncStatusProvider(scope)),
                  ),
                ),
                data: (status) => Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    HeroMetricCard(
                      label: 'Company ${status.meta.company}',
                      value: status.meta.stale ? 'Stale' : 'Synced',
                      valueColor: status.meta.stale
                          ? const Color(0xFFFFCF7D)
                          : AppTokens.accentLime,
                      badge: PillBadge(
                        label: status.lastAttempt,
                        color: AppTokens.onAccentLime,
                        backgroundColor: AppTokens.accentLime,
                      ),
                      subtitle: 'Cutoff: ${formatIst(status.meta.cutoff)}',
                      footerLabel: 'Batch',
                      footerValue: status.meta.batch,
                    ),
                    if (status.meta.stale) ...[
                      const SizedBox(height: 12),
                      const StatusBanner(
                        icon: Icons.warning_amber_rounded,
                        label: 'Published snapshot is stale.',
                        color: AppTokens.warning,
                        backgroundColor: AppTokens.warningTint,
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 18),
              Text(
                'Recent attempts',
                style: Theme.of(context).textTheme.titleMedium,
              ),
              const SizedBox(height: 10),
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
                            leading: Container(
                              width: 40,
                              height: 40,
                              decoration: BoxDecoration(
                                color: isError
                                    ? AppTokens.errorTint
                                    : AppTokens.softMint,
                                borderRadius: BorderRadius.circular(10),
                              ),
                              child: Icon(
                                isError
                                    ? Icons.error_outline_rounded
                                    : Icons.sync_rounded,
                                color: isError
                                    ? AppTokens.error
                                    : AppTokens.primaryEmerald,
                              ),
                            ),
                            title: Text(
                              attempt.batch ?? attempt.id ?? 'Sync attempt',
                              style: const TextStyle(fontWeight: FontWeight.w700),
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
                              style: const TextStyle(
                                fontSize: 12,
                                color: AppTokens.muted,
                              ),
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
