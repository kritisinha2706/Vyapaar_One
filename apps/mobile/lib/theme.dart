import 'package:flutter/material.dart';

/// Design tokens from Design.md.
abstract final class AppTokens {
  static const Color ink = Color(0xFF142238);
  static const Color surface = Color(0xFFF5F7FA);
  static const Color primary = Color(0xFF174EA6);
  static const Color success = Color(0xFF14633F);
  static const Color warning = Color(0xFF854D0E);
  static const Color error = Color(0xFFA51D28);
  static const Color muted = Color(0xFF526074);
  static const Color cardBorder = Color(0xFFDCE3EE);

  static const double minTouchTarget = 48.0;
}

ThemeData buildAppTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppTokens.primary,
    primary: AppTokens.primary,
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
      backgroundColor: Colors.white,
      foregroundColor: AppTokens.ink,
      elevation: 0,
      scrolledUnderElevation: 1,
      surfaceTintColor: Colors.transparent,
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: AppTokens.cardBorder),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      constraints: const BoxConstraints(minHeight: AppTokens.minTouchTarget),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: AppTokens.cardBorder),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: AppTokens.cardBorder),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: AppTokens.primary, width: 1.5),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size(AppTokens.minTouchTarget, AppTokens.minTouchTarget),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(AppTokens.minTouchTarget, AppTokens.minTouchTarget),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        minimumSize: const Size(AppTokens.minTouchTarget, AppTokens.minTouchTarget),
      ),
    ),
    navigationBarTheme: const NavigationBarThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      indicatorColor: Color(0xFFE3ECFA),
      height: 68,
    ),
    textTheme: const TextTheme(
      headlineSmall: TextStyle(
        color: AppTokens.ink,
        fontWeight: FontWeight.w700,
        fontSize: 22,
      ),
      titleLarge: TextStyle(
        color: AppTokens.ink,
        fontWeight: FontWeight.w700,
        fontSize: 18,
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
