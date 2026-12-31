import 'dart:convert';

import 'package:dio/dio.dart';

const String _configuredNeonAuthUrl = String.fromEnvironment('NEON_AUTH_URL');

/// Base URL for Neon Managed Better Auth REST endpoints.
/// Defaults to the API proxy (`vyapaar-one.onrender.com/v1/auth`) so mobile
/// networks with flaky direct IPv4-only AWS DNS resolve reliably via Cloudflare.
/// Uses `NEON_AUTH_URL` dart-define when non-empty.
const String neonAuthBaseUrl = _configuredNeonAuthUrl != ''
    ? _configuredNeonAuthUrl
    : 'https://vyapaar-one.onrender.com/v1/auth';

const String _defaultTrustedOrigin = 'https://vyapaar-one.vercel.app';

/// Authenticated user returned by Neon Managed Better Auth.
class NeonAuthUser {
  const NeonAuthUser({
    required this.id,
    required this.email,
    required this.name,
    required this.emailVerified,
  });

  final String id;
  final String email;
  final String name;
  final bool emailVerified;

  factory NeonAuthUser.fromJson(Map<String, dynamic> json) {
    final id = json['id'];
    final email = json['email'];
    final name = json['name'];
    final emailVerified = json['emailVerified'];

    if (id is! String || id.isEmpty) {
      throw const NeonAuthException(
        message: 'Authentication response did not include a valid user id.',
        code: 'INVALID_RESPONSE',
      );
    }
    if (email is! String || email.isEmpty) {
      throw const NeonAuthException(
        message: 'Authentication response did not include a valid email.',
        code: 'INVALID_RESPONSE',
      );
    }

    return NeonAuthUser(
      id: id,
      email: email,
      name: name is String ? name : '',
      emailVerified: emailVerified is bool ? emailVerified : false,
    );
  }
}

/// Active Neon Auth session containing the user profile, an EdDSA JWT suitable
/// for `Authorization: Bearer <token>`, and the raw session cookie header value.
class NeonAuthSession {
  const NeonAuthSession({
    required this.user,
    required this.token,
    this.cookie,
  });

  final NeonAuthUser user;
  final String token;
  final String? cookie;
}

/// Typed exception thrown by [NeonAuthClient] operations.
class NeonAuthException implements Exception {
  const NeonAuthException({
    required this.message,
    this.statusCode,
    this.code,
  });

  final String message;
  final int? statusCode;
  final String? code;

  @override
  String toString() {
    final parts = <String>['NeonAuthException'];
    if (code != null && code!.isNotEmpty) {
      parts.add('($code)');
    }
    if (statusCode != null) {
      parts.add('[HTTP $statusCode]');
    }
    return '${parts.join(' ')}: $message';
  }
}

/// REST client interface for Neon Managed Better Auth.
abstract interface class NeonAuthClient {
  Future<NeonAuthSession> signInWithEmail({
    required String email,
    required String password,
  });

  Future<NeonAuthSession> signUpWithEmail({
    required String name,
    required String email,
    required String password,
  });

  Future<String> fetchJwt({String? cookie});

  Future<void> signOut({String? cookie});
}

/// Dio-backed implementation of [NeonAuthClient].
class DioNeonAuthClient implements NeonAuthClient {
  DioNeonAuthClient({
    String baseUrl = neonAuthBaseUrl,
    String origin = _defaultTrustedOrigin,
    Dio? dio,
  })  : _origin = origin,
        _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: _normalizeBaseUrl(baseUrl),
                connectTimeout: const Duration(seconds: 20),
                receiveTimeout: const Duration(seconds: 20),
                sendTimeout: const Duration(seconds: 20),
              ),
            );

  final Dio _dio;
  final String _origin;

  static String _normalizeBaseUrl(String raw) {
    final trimmed = raw.trim();
    if (trimmed.endsWith('/')) {
      return trimmed.substring(0, trimmed.length - 1);
    }
    return trimmed;
  }

  Map<String, String> _baseHeaders({String? cookie}) {
    final headers = <String, String>{
      'Origin': _origin,
      'Content-Type': 'application/json',
    };
    if (cookie != null && cookie.isNotEmpty) {
      headers['Cookie'] = cookie;
    }
    return headers;
  }

  static String? _extractCookieHeader(Headers headers) {
    final cookiePairs = <String, String>{};
    for (final entry in headers.map.entries) {
      if (entry.key.toLowerCase() != 'set-cookie') continue;
      for (final rawHeader in entry.value) {
        final pair = rawHeader.split(';').first.trim();
        final eqIndex = pair.indexOf('=');
        if (eqIndex <= 0) continue;
        final name = pair.substring(0, eqIndex).trim();
        if (name.isEmpty) continue;
        cookiePairs[name] = pair;
      }
    }
    if (cookiePairs.isEmpty) return null;
    return cookiePairs.values.join('; ');
  }

  Map<String, dynamic> _parseJsonObject(dynamic raw) {
    if (raw is Map<String, dynamic>) {
      return raw;
    }
    if (raw is Map) {
      return Map<String, dynamic>.from(raw);
    }
    if (raw is String && raw.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(raw);
        if (decoded is Map<String, dynamic>) return decoded;
        if (decoded is Map) return Map<String, dynamic>.from(decoded);
      } catch (_) {
        throw const NeonAuthException(
          message: 'Authentication server returned a non-JSON response.',
          code: 'INVALID_RESPONSE',
        );
      }
    }
    throw const NeonAuthException(
      message: 'Authentication server returned an empty or invalid response.',
      code: 'INVALID_RESPONSE',
    );
  }

  Map<String, dynamic>? _tryExtractErrorMap(dynamic raw) {
    if (raw is Map<String, dynamic>) return raw;
    if (raw is Map) return Map<String, dynamic>.from(raw);
    if (raw is String && raw.trim().isNotEmpty) {
      try {
        final decoded = jsonDecode(raw);
        if (decoded is Map<String, dynamic>) return decoded;
        if (decoded is Map) return Map<String, dynamic>.from(decoded);
      } catch (_) {
        return null;
      }
    }
    return null;
  }

  NeonAuthException _mapDioError(DioException err) {
    final status = err.response?.statusCode;
    final data = _tryExtractErrorMap(err.response?.data);
    if (data != null) {
      final nestedRaw = data['error'];
      final nested =
          nestedRaw is Map ? Map<String, dynamic>.from(nestedRaw) : null;
      final codeValue = data['code'] ?? nested?['code'];
      final messageValue = data['message'] ?? nested?['message'];
      final code = codeValue is String && codeValue.isNotEmpty
          ? codeValue
          : (codeValue != null ? codeValue.toString() : null);
      final message = messageValue is String && messageValue.isNotEmpty
          ? messageValue
          : null;
      if (message != null) {
        return NeonAuthException(
          message: message,
          statusCode: status,
          code: code,
        );
      }
    }

    if (status == 400) {
      return const NeonAuthException(
        message: 'Invalid authentication request. Please check your details.',
        statusCode: 400,
        code: 'INVALID_REQUEST',
      );
    }
    if (status == 401) {
      return const NeonAuthException(
        message: 'Invalid credentials or expired session.',
        statusCode: 401,
        code: 'UNAUTHORIZED',
      );
    }
    if (status == 403) {
      return const NeonAuthException(
        message: 'Authentication request was denied.',
        statusCode: 403,
        code: 'FORBIDDEN',
      );
    }
    if (status == 409 || status == 422) {
      return NeonAuthException(
        message: 'Could not complete authentication request.',
        statusCode: status,
        code: 'AUTH_CONFLICT',
      );
    }
    if (status != null && status >= 500) {
      return NeonAuthException(
        message: 'Authentication service is temporarily unavailable.',
        statusCode: status,
        code: 'SERVER_ERROR',
      );
    }

    if (err.type == DioExceptionType.connectionTimeout ||
        err.type == DioExceptionType.receiveTimeout ||
        err.type == DioExceptionType.sendTimeout) {
      return const NeonAuthException(
        message: 'Authentication server timed out. Please retry on a stable connection.',
        code: 'NETWORK_ERROR',
      );
    }
    if (err.type == DioExceptionType.connectionError) {
      return const NeonAuthException(
        message: 'Unable to reach the authentication server. Check internet/DNS or switch networks and retry.',
        code: 'NETWORK_ERROR',
      );
    }
    if (err.type == DioExceptionType.badCertificate) {
      return const NeonAuthException(
        message: 'Secure connection (SSL) to the authentication server failed.',
        code: 'TLS_ERROR',
      );
    }

    return NeonAuthException(
      message: 'Authentication request failed.',
      statusCode: status,
      code: 'REQUEST_FAILED',
    );
  }

  NeonAuthUser _parseUser(Map<String, dynamic> data) {
    final rawUser = data['user'];
    if (rawUser is Map<String, dynamic>) {
      return NeonAuthUser.fromJson(rawUser);
    }
    if (rawUser is Map) {
      return NeonAuthUser.fromJson(Map<String, dynamic>.from(rawUser));
    }
    throw const NeonAuthException(
      message: 'Authentication response did not include a user object.',
      code: 'INVALID_RESPONSE',
    );
  }

  Future<Response<dynamic>> _retryTransient(
    Future<Response<dynamic>> Function() send, {
    bool retryReceiveTimeout = false,
  }) async {
    try {
      return await send();
    } on DioException catch (err) {
      final isTransient = err.type == DioExceptionType.connectionError ||
          err.type == DioExceptionType.connectionTimeout ||
          (retryReceiveTimeout &&
              (err.type == DioExceptionType.receiveTimeout ||
                  err.type == DioExceptionType.sendTimeout));
      if (!isTransient) rethrow;
      await Future<void>.delayed(const Duration(milliseconds: 600));
      return send();
    }
  }

  Future<NeonAuthSession> _authenticate({
    required String path,
    required Map<String, dynamic> payload,
  }) async {
    try {
      final response = await _retryTransient(
        () => _dio.post<dynamic>(
          path,
          data: payload,
          options: Options(headers: _baseHeaders()),
        ),
      );
      final data = _parseJsonObject(response.data);
      final user = _parseUser(data);
      final cookie = _extractCookieHeader(response.headers);
      final jwt = await fetchJwt(cookie: cookie);
      return NeonAuthSession(
        user: user,
        token: jwt,
        cookie: cookie,
      );
    } on NeonAuthException {
      rethrow;
    } on DioException catch (err) {
      throw _mapDioError(err);
    } catch (_) {
      throw const NeonAuthException(
        message: 'Unexpected error while authenticating.',
        code: 'UNKNOWN_ERROR',
      );
    }
  }

  @override
  Future<NeonAuthSession> signInWithEmail({
    required String email,
    required String password,
  }) {
    return _authenticate(
      path: '/sign-in/email',
      payload: <String, dynamic>{
        'email': email.trim(),
        'password': password,
      },
    );
  }

  @override
  Future<NeonAuthSession> signUpWithEmail({
    required String name,
    required String email,
    required String password,
  }) {
    return _authenticate(
      path: '/sign-up/email',
      payload: <String, dynamic>{
        'name': name.trim(),
        'email': email.trim(),
        'password': password,
      },
    );
  }

  @override
  Future<String> fetchJwt({String? cookie}) async {
    try {
      final response = await _retryTransient(
        () => _dio.get<dynamic>(
          '/token',
          options: Options(headers: _baseHeaders(cookie: cookie)),
        ),
        retryReceiveTimeout: true,
      );
      final data = _parseJsonObject(response.data);
      final token = data['token'];
      if (token is! String || token.isEmpty) {
        throw const NeonAuthException(
          message: 'Authentication server did not return a valid JWT.',
          code: 'MISSING_TOKEN',
        );
      }
      return token;
    } on NeonAuthException {
      rethrow;
    } on DioException catch (err) {
      throw _mapDioError(err);
    } catch (_) {
      throw const NeonAuthException(
        message: 'Unexpected error while fetching authentication token.',
        code: 'UNKNOWN_ERROR',
      );
    }
  }

  @override
  Future<void> signOut({String? cookie}) async {
    try {
      await _dio.post<dynamic>(
        '/sign-out',
        data: const <String, dynamic>{},
        options: Options(headers: _baseHeaders(cookie: cookie)),
      );
    } on DioException catch (err) {
      throw _mapDioError(err);
    } catch (_) {
      throw const NeonAuthException(
        message: 'Unexpected error while signing out.',
        code: 'UNKNOWN_ERROR',
      );
    }
  }
}
