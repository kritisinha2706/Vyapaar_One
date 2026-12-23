import 'package:dio/dio.dart';
import 'models.dart';
import 'screens/dealer_screen.dart';

/// Configurable API base URL. Defaults to Android emulator host loopback.
const String apiBaseUrl = String.fromEnvironment(
  'API_BASE_URL',
  defaultValue: 'http://10.0.2.2:3000',
);

abstract interface class PilotApiClient {
  Future<SyncStatus> getSyncStatus({
    required String token,
    required String company,
  });

  Future<DashboardSummary> getDashboard({
    required String token,
    required String company,
  });

  Future<StockResponse> getStock({
    required String token,
    required String company,
    String? yard,
    String? sku,
  });

  Future<BillsResponse> getOpenBills({
    required String token,
    required String company,
    required String party,
  });

  Future<Map<String, dynamic>> submitDispatch({
    required String token,
    required String company,
    required String vehicleNo,
    required String grossKg,
    required String tareKg,
    required List<Map<String, dynamic>> lines,
    String? idempotencyKey,
  });

  Future<List<DealerCatalogueItem>> fetchDealerCatalogue({
    required String token,
    required String company,
  });

  Future<String> submitDealerOrder({
    required String token,
    required String company,
    required String partyCode,
    required List<Map<String, dynamic>> lines,
    required String shipToAddress,
    required String requestedDate,
    required String freightPayer,
    String? idempotencyKey,
  });
}

class DioPilotApiClient implements PilotApiClient {
  DioPilotApiClient({required String baseUrl, Dio? dio})
      : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: baseUrl,
                connectTimeout: const Duration(seconds: 10),
                receiveTimeout: const Duration(seconds: 10),
              ),
            );

  final Dio _dio;
  static int _idempotencySeq = 0;

  static String _generateIdempotencyKey() {
    _idempotencySeq += 1;
    return 'mob-${DateTime.now().microsecondsSinceEpoch}-$_idempotencySeq';
  }

  Options _authOptions(String token) {
    return Options(headers: {'Authorization': 'Bearer $token'});
  }

  Future<Map<String, dynamic>> _getJson(
    String path, {
    required String token,
    required Map<String, dynamic> queryParameters,
  }) async {
    try {
      final response = await _dio.get<Map<String, dynamic>>(
        path,
        queryParameters: queryParameters,
        options: _authOptions(token),
      );
      final data = response.data;
      if (data == null) {
        throw const PilotApiException(
          code: 'INVALID_RESPONSE',
          message: 'Server returned an empty response.',
        );
      }
      return data;
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  Future<Map<String, dynamic>> _postJson(
    String path, {
    required String token,
    required Map<String, dynamic> queryParameters,
    required Map<String, dynamic> data,
    String? idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<Map<String, dynamic>>(
        path,
        queryParameters: queryParameters,
        data: data,
        options: Options(
          headers: {
            'Authorization': 'Bearer $token',
            'Content-Type': 'application/json',
            'Idempotency-Key': idempotencyKey ?? _generateIdempotencyKey(),
          },
        ),
      );
      final body = response.data;
      if (body == null) {
        throw const PilotApiException(
          code: 'INVALID_RESPONSE',
          message: 'Server returned an empty response.',
        );
      }
      return body;
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  PilotApiException _mapDioError(DioException err) {
    final status = err.response?.statusCode;
    final data = err.response?.data;
    if (data is Map<String, dynamic>) {
      final nested = data['error'] is Map<String, dynamic>
          ? data['error'] as Map<String, dynamic>
          : null;
      final code = (data['code'] ?? nested?['code']) as String?;
      final message = (data['message'] ?? nested?['message']) as String?;
      final requestId = (data['requestId'] ?? nested?['requestId']) as String?;
      if (code != null && message != null) {
        return PilotApiException(
          code: code,
          message: message,
          statusCode: status,
          requestId: requestId,
        );
      }
    }

    if (status == 401) {
      return const PilotApiException(
        code: 'UNAUTHENTICATED',
        message: 'Your session is invalid or expired. Please sign in again.',
        statusCode: 401,
      );
    }
    if (status == 403) {
      return const PilotApiException(
        code: 'FORBIDDEN',
        message: 'You do not have permission to view this company.',
        statusCode: 403,
      );
    }
    if (status == 409) {
      return const PilotApiException(
        code: 'NO_SNAPSHOT',
        message: 'No snapshot has been published yet.',
        statusCode: 409,
      );
    }

    if (err.type == DioExceptionType.connectionTimeout ||
        err.type == DioExceptionType.receiveTimeout ||
        err.type == DioExceptionType.sendTimeout ||
        err.type == DioExceptionType.connectionError) {
      return const PilotApiException(
        code: 'NETWORK_ERROR',
        message: 'Unable to reach the server. Check your connection.',
      );
    }

    return PilotApiException(
      code: 'REQUEST_FAILED',
      message: err.message ?? 'Request failed.',
      statusCode: status,
    );
  }

  @override
  Future<SyncStatus> getSyncStatus({
    required String token,
    required String company,
  }) async {
    final json = await _getJson(
      '/v1/sync/status',
      token: token,
      queryParameters: {'company': company},
    );
    return SyncStatus.fromJson(json);
  }

  @override
  Future<DashboardSummary> getDashboard({
    required String token,
    required String company,
  }) async {
    final json = await _getJson(
      '/v1/dashboard',
      token: token,
      queryParameters: {'company': company},
    );
    return DashboardSummary.fromJson(json);
  }

  @override
  Future<StockResponse> getStock({
    required String token,
    required String company,
    String? yard,
    String? sku,
  }) async {
    final params = <String, dynamic>{'company': company};
    if (yard != null && yard.isNotEmpty) params['yard'] = yard;
    if (sku != null && sku.isNotEmpty) params['sku'] = sku;
    final json = await _getJson(
      '/v1/stock',
      token: token,
      queryParameters: params,
    );
    return StockResponse.fromJson(json);
  }

  @override
  Future<BillsResponse> getOpenBills({
    required String token,
    required String company,
    required String party,
  }) async {
    final json = await _getJson(
      '/v1/parties/${Uri.encodeComponent(party)}/open-bills',
      token: token,
      queryParameters: {'company': company},
    );
    return BillsResponse.fromJson(json);
  }

  @override
  Future<Map<String, dynamic>> submitDispatch({
    required String token,
    required String company,
    required String vehicleNo,
    required String grossKg,
    required String tareKg,
    required List<Map<String, dynamic>> lines,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dispatches',
      token: token,
      queryParameters: {'company': company},
      data: {
        'vehicleNo': vehicleNo,
        'grossKg': grossKg,
        'tareKg': tareKg,
        'lines': lines,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<List<DealerCatalogueItem>> fetchDealerCatalogue({
    required String token,
    required String company,
  }) async {
    final json = await _getJson(
      '/v1/dealer/catalogue',
      token: token,
      queryParameters: {'company': company},
    );
    final rawItems = json['items'] as List<dynamic>? ?? const [];
    return rawItems.map((entry) {
      final m = entry as Map<String, dynamic>;
      final sku = (m['sku'] as String?) ?? '';
      final diameterRaw = m['diameterMm'];
      final diameterMm = diameterRaw is int
          ? diameterRaw
          : int.tryParse(diameterRaw?.toString() ?? '') ??
              int.tryParse(sku.replaceAll(RegExp(r'[^0-9]'), '')) ??
              0;
      return DealerCatalogueItem(
        brand: (m['brand'] as String?) ?? 'General',
        grade: (m['grade'] as String?) ?? (m['category'] as String?) ?? '',
        diameterMm: diameterMm,
        sku: sku,
        unit: (m['unit'] as String?) ?? 'unit',
        rate: m['rate']?.toString() ?? '0.00',
      );
    }).toList();
  }

  @override
  Future<String> submitDealerOrder({
    required String token,
    required String company,
    required String partyCode,
    required List<Map<String, dynamic>> lines,
    required String shipToAddress,
    required String requestedDate,
    required String freightPayer,
    String? idempotencyKey,
  }) async {
    final json = await _postJson(
      '/v1/orders',
      token: token,
      queryParameters: {'company': company},
      data: {
        'partyCode': partyCode,
        'lines': lines,
        'shipToAddress': shipToAddress,
        'requestedDate': requestedDate,
        'freightPayer': freightPayer,
      },
      idempotencyKey: idempotencyKey,
    );
    final order = json['order'];
    if (order is Map<String, dynamic>) {
      final ref = order['number'] ?? order['id'];
      if (ref != null && ref.toString().isNotEmpty) return ref.toString();
    }
    final direct = json['number'] ?? json['orderNumber'] ?? json['id'];
    if (direct != null && direct.toString().isNotEmpty) {
      return direct.toString();
    }
    throw const PilotApiException(
      code: 'INVALID_RESPONSE',
      message: 'Server did not return an order reference.',
    );
  }
}
