import 'package:flutter/material.dart';
import 'models.dart';
import 'theme.dart';

/// VyaparOne V-mark logo matching DS01 / A01 / A03 / O01.
class VyaparLogoMark extends StatelessWidget {
  const VyaparLogoMark({
    super.key,
    this.size = 36,
    this.backgroundColor = AppTokens.darkEmerald,
    this.borderRadius = 10,
  });

  final double size;
  final Color backgroundColor;
  final double borderRadius;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(borderRadius),
      ),
      padding: EdgeInsets.all(size * 0.22),
      child: CustomPaint(
        painter: _VyaparLogoPainter(),
      ),
    );
  }
}

class _VyaparLogoPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;

    final limePaint = Paint()
      ..color = AppTokens.accentLime
      ..style = PaintingStyle.fill;

    final vPath = Path()
      ..moveTo(0, h * 0.08)
      ..lineTo(w * 0.42, h * 0.94)
      ..lineTo(w * 0.58, h * 0.94)
      ..lineTo(w, h * 0.08)
      ..lineTo(w * 0.78, h * 0.08)
      ..lineTo(w * 0.50, h * 0.70)
      ..lineTo(w * 0.22, h * 0.08)
      ..close();

    canvas.drawPath(vPath, limePaint);

    final whitePaint = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.fill;

    final barRect = RRect.fromRectAndRadius(
      Rect.fromLTWH(w * 0.30, h * 0.08, w * 0.40, h * 0.18),
      Radius.circular(h * 0.06),
    );
    canvas.drawRRect(barRect, whitePaint);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// Compact semantic status pill used across all mobile screens.
class PillBadge extends StatelessWidget {
  const PillBadge({
    super.key,
    required this.label,
    this.color = AppTokens.onSoftMint,
    this.backgroundColor = AppTokens.softMint,
    this.borderColor,
    this.icon,
  });

  final String label;
  final Color color;
  final Color backgroundColor;
  final Color? borderColor;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(999),
        border: borderColor == null ? null : Border.all(color: borderColor!),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: color),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: TextStyle(
              color: color,
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

/// Deep emerald hero Bento card (O01, AC01, Y06).
class HeroMetricCard extends StatelessWidget {
  const HeroMetricCard({
    super.key,
    required this.label,
    required this.value,
    this.valueKey,
    this.valueColor = Colors.white,
    this.badge,
    this.subtitle,
    this.footerLabel,
    this.footerValue,
    this.footerValueColor = Colors.white,
    this.chart,
    this.onTap,
  });

  final String label;
  final String value;
  final Key? valueKey;
  final Color valueColor;
  final Widget? badge;
  final String? subtitle;
  final String? footerLabel;
  final String? footerValue;
  final Color footerValueColor;
  final Widget? chart;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final content = Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        color: AppTokens.darkEmerald,
        borderRadius: BorderRadius.circular(AppTokens.heroRadius),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: const TextStyle(
                    color: AppTokens.softMint,
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
              if (badge != null) badge!,
            ],
          ),
          const SizedBox(height: 8),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              key: valueKey,
              style: TextStyle(
                color: valueColor,
                fontSize: 32,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.6,
                fontFeatures: AppTokens.tabular,
              ),
            ),
          ),
          if (subtitle != null) ...[
            const SizedBox(height: 6),
            Text(
              subtitle!,
              style: TextStyle(
                color: AppTokens.softMint.withValues(alpha: 0.85),
                fontSize: 12,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
          if (chart != null) ...[
            const SizedBox(height: 14),
            chart!,
          ],
          if (footerLabel != null && footerValue != null) ...[
            const SizedBox(height: 14),
            Container(
              height: 1,
              color: Colors.white.withValues(alpha: 0.12),
            ),
            const SizedBox(height: 12),
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  footerLabel!,
                  style: TextStyle(
                    color: AppTokens.softMint.withValues(alpha: 0.88),
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                  ),
                ),
                Text(
                  footerValue!,
                  style: TextStyle(
                    color: footerValueColor,
                    fontSize: 15,
                    fontWeight: FontWeight.w700,
                    fontFeatures: AppTokens.tabular,
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );

    if (onTap == null) return content;
    return Material(
      color: Colors.transparent,
      borderRadius: BorderRadius.circular(AppTokens.heroRadius),
      child: InkWell(
        borderRadius: BorderRadius.circular(AppTokens.heroRadius),
        onTap: onTap,
        child: content,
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
        borderRadius: BorderRadius.circular(AppTokens.controlRadius),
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
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: color.withValues(alpha: 0.12),
                borderRadius: BorderRadius.circular(16),
              ),
              child: Icon(icon, size: 30, color: color),
            ),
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
