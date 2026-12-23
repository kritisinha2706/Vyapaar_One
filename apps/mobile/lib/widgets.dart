import 'package:flutter/material.dart';
import '../models.dart';
import '../theme.dart';

class DemoDataBadge extends StatelessWidget {
  const DemoDataBadge({super.key});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: const Color(0xFFFEF3C7),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: AppTokens.warning.withValues(alpha: 0.45)),
      ),
      child: const Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.science_outlined, size: 16, color: AppTokens.warning),
          SizedBox(width: 6),
          Text(
            'Demo data',
            style: TextStyle(
              color: AppTokens.warning,
              fontWeight: FontWeight.w700,
              fontSize: 12,
            ),
          ),
        ],
      ),
    );
  }
}

class StatusBanner extends StatelessWidget {
  const StatusBanner({
    super.key,
    required this.icon,
    required this.label,
    required this.color,
    required this.backgroundColor,
  });

  final IconData icon;
  final String label;
  final Color color;
  final Color backgroundColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: color),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              label,
              style: TextStyle(
                color: color,
                fontWeight: FontWeight.w600,
                fontSize: 13,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class ApiErrorView extends StatelessWidget {
  const ApiErrorView({
    super.key,
    required this.error,
    required this.onRetry,
    this.fallbackTitle = 'Could not load data',
  });

  final Object error;
  final VoidCallback onRetry;
  final String fallbackTitle;

  @override
  Widget build(BuildContext context) {
    final apiError = error is PilotApiException ? error as PilotApiException : null;

    final (IconData icon, Color color, String title, String detail) =
        switch (apiError) {
      PilotApiException(isNoSnapshot: true) => (
          Icons.hourglass_empty_rounded,
          AppTokens.warning,
          'Waiting for first import',
          'No published snapshot is available for this company yet.',
        ),
      PilotApiException(isForbidden: true) => (
          Icons.block_rounded,
          AppTokens.error,
          'Access denied',
          apiError.message,
        ),
      PilotApiException(isUnauthenticated: true) => (
          Icons.lock_outline_rounded,
          AppTokens.error,
          'Sign-in required',
          apiError.message,
        ),
      PilotApiException(isNetworkError: true) => (
          Icons.wifi_off_rounded,
          AppTokens.warning,
          'Offline or server unreachable',
          apiError.message,
        ),
      PilotApiException() => (
          Icons.error_outline_rounded,
          AppTokens.error,
          fallbackTitle,
          apiError.message,
        ),
      _ => (
          Icons.error_outline_rounded,
          AppTokens.error,
          fallbackTitle,
          'Please try again in a moment.',
        ),
    };

    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 42, color: color),
            const SizedBox(height: 12),
            Text(
              title,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.titleLarge?.copyWith(color: color),
            ),
            const SizedBox(height: 8),
            Text(
              detail,
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: AppTokens.muted,
                  ),
            ),
            if (apiError?.requestId != null &&
                apiError!.requestId!.trim().isNotEmpty) ...[
              const SizedBox(height: 8),
              SelectableText(
                'Request ID: ${apiError.requestId!.trim()}',
                textAlign: TextAlign.center,
                style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: AppTokens.muted,
                      fontFamily: 'monospace',
                    ),
              ),
            ],
            const SizedBox(height: 16),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Retry'),
            ),
          ],
        ),
      ),
    );
  }
}
