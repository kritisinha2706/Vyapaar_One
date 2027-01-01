import 'package:flutter/material.dart';

/// VyaparOne Industrial-Fintech Bento Design System tokens (DS01 Mobile).
abstract final class AppTokens {
  // Brand & Accent
  static const Color primaryEmerald = Color(0xFF124C3D);
  static const Color darkEmerald = Color(0xFF0C3028);
  static const Color accentLime = Color(0xFFC5EF78);
  static const Color onAccentLime = Color(0xFF0C3028);
  static const Color softMint = Color(0xFFE2F4EA);
  static const Color onSoftMint = Color(0xFF124C3D);

  // Neutrals (Light)
  static const Color ink = Color(0xFF171C1A);
  static const Color surface = Color(0xFFF5F6F8);
  static const Color cardSurface = Color(0xFFFFFFFF);
  static const Color surfaceSecondary = Color(0xFFF0F3F2);
  static const Color muted = Color(0xFF69736F);
  static const Color cardBorder = Color(0xFFE3E8E5);

  // Semantic Status
  static const Color primary = primaryEmerald;
  static const Color success = Color(0xFF16865B);
  static const Color successTint = Color(0xFFE6F5EE);
  static const Color warning = Color(0xFFD98A22);
  static const Color warningTint = Color(0xFFFDF3E6);
  static const Color error = Color(0xFFD64545);
  static const Color errorTint = Color(0xFFFDECEC);
  static const Color info = Color(0xFF4774D4);
  static const Color infoTint = Color(0xFFEDF2FC);

  // Dark Palette Tokens
  static const Color darkBg = Color(0xFF0B1411);
  static const Color darkSurface = Color(0xFF15221C);
  static const Color darkBorder = Color(0xFF293D33);

  // Sizing
  static const double minTouchTarget = 48.0;
  static const double primaryCtaHeight = 52.0;
  static const double cardRadius = 16.0;
  static const double heroRadius = 20.0;
  static const double controlRadius = 12.0;

  static const List<FontFeature> tabular = [FontFeature.tabularFigures()];
}

ThemeData buildAppTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppTokens.primaryEmerald,
    primary: AppTokens.primaryEmerald,
    onPrimary: Colors.white,
    secondary: AppTokens.accentLime,
    onSecondary: AppTokens.onAccentLime,
    surface: AppTokens.surface,
    error: AppTokens.error,
    onSurface: AppTokens.ink,
    brightness: Brightness.light,
  );

  return ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    scaffoldBackgroundColor: AppTokens.surface,
    materialTapTargetSize: MaterialTapTargetSize.padded,
    appBarTheme: const AppBarTheme(
      backgroundColor: AppTokens.surface,
      foregroundColor: AppTokens.ink,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      titleTextStyle: TextStyle(
        color: AppTokens.ink,
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.3,
      ),
    ),
    cardTheme: CardThemeData(
      color: AppTokens.cardSurface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppTokens.cardRadius),
        side: const BorderSide(color: AppTokens.cardBorder),
      ),
    ),
    dividerTheme: const DividerThemeData(
      color: AppTokens.cardBorder,
      thickness: 1,
      space: 1,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      constraints: const BoxConstraints(minHeight: AppTokens.minTouchTarget),
      labelStyle: const TextStyle(
        color: AppTokens.muted,
        fontSize: 13,
        fontWeight: FontWeight.w500,
      ),
      hintStyle: const TextStyle(
        color: Color(0xFF94A09B),
        fontSize: 14,
      ),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppTokens.controlRadius),
        borderSide: const BorderSide(color: AppTokens.cardBorder),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppTokens.controlRadius),
        borderSide: const BorderSide(color: AppTokens.cardBorder),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppTokens.controlRadius),
        borderSide: const BorderSide(color: AppTokens.primaryEmerald, width: 1.5),
      ),
      errorBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(AppTokens.controlRadius),
        borderSide: const BorderSide(color: AppTokens.error),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: AppTokens.primaryEmerald,
        foregroundColor: Colors.white,
        minimumSize: const Size(AppTokens.minTouchTarget, AppTokens.primaryCtaHeight),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
        ),
        textStyle: const TextStyle(
          fontSize: 15,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: AppTokens.ink,
        side: const BorderSide(color: AppTokens.cardBorder),
        backgroundColor: Colors.white,
        minimumSize: const Size(AppTokens.minTouchTarget, AppTokens.minTouchTarget),
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(AppTokens.controlRadius),
        ),
        textStyle: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: AppTokens.primaryEmerald,
        minimumSize: const Size(AppTokens.minTouchTarget, AppTokens.minTouchTarget),
        textStyle: const TextStyle(
          fontSize: 14,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Colors.white,
      selectedColor: AppTokens.primaryEmerald,
      checkmarkColor: Colors.white,
      side: const BorderSide(color: AppTokens.cardBorder),
      shape: const StadiumBorder(),
      labelStyle: const TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w600,
        color: AppTokens.ink,
      ),
      secondaryLabelStyle: const TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w600,
        color: Colors.white,
      ),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      indicatorColor: AppTokens.softMint,
      height: 68,
      iconTheme: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return const IconThemeData(color: AppTokens.primaryEmerald, size: 24);
        }
        return const IconThemeData(color: AppTokens.muted, size: 24);
      }),
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        if (states.contains(WidgetState.selected)) {
          return const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w700,
            color: AppTokens.primaryEmerald,
          );
        }
        return const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: AppTokens.muted,
        );
      }),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: AppTokens.darkEmerald,
      contentTextStyle: const TextStyle(color: Colors.white, fontSize: 13),
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    textTheme: const TextTheme(
      headlineMedium: TextStyle(
        color: AppTokens.ink,
        fontWeight: FontWeight.w700,
        fontSize: 28,
        letterSpacing: -0.5,
      ),
      headlineSmall: TextStyle(
        color: AppTokens.ink,
        fontWeight: FontWeight.w700,
        fontSize: 22,
        letterSpacing: -0.35,
      ),
      titleLarge: TextStyle(
        color: AppTokens.ink,
        fontWeight: FontWeight.w700,
        fontSize: 18,
        letterSpacing: -0.2,
      ),
      titleMedium: TextStyle(
        color: AppTokens.ink,
        fontWeight: FontWeight.w600,
        fontSize: 15,
      ),
      bodyMedium: TextStyle(
        color: AppTokens.ink,
        fontSize: 14,
      ),
      bodySmall: TextStyle(
        color: AppTokens.muted,
        fontSize: 12,
      ),
    ),
  );
}
