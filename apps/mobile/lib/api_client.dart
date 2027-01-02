import 'dart:convert';
import 'package:dio/dio.dart';
import 'models.dart';
import 'screens/dealer_screen.dart';

const String _configuredApiBaseUrl = String.fromEnvironment('API_BASE_URL');

/// Configurable API base URL.
/// Uses `API_BASE_URL` dart-define when non-empty; otherwise defaults to
/// production Render API in release builds and Android emulator host loopback in debug.
const String apiBaseUrl = _configuredApiBaseUrl != ''
    ? _configuredApiBaseUrl
    : (bool.fromEnvironment('dart.vm.product')
        ? 'https://vyapaar-one.onrender.com'
        : 'http://10.0.2.2:3000');

/// Backward-compatible interface kept stable for existing fakes/tests.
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
    String godown = 'A',
    String? idempotencyKey,
  });
}

/// Full API client interface covering health, pilot, ops, finance, and dealer routes.
abstract interface class VyapaarApiClient implements PilotApiClient {
  // --- Health ---
  Future<HealthStatus> getHealthLive();
  Future<HealthStatus> getHealthReady();

  // --- Pilot ---
  Future<Map<String, dynamic>> publishFixtureBatch({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<SyncAttemptsResponse> getSyncAttempts({
    required String token,
    required String company,
    int? limit,
  });

  // --- Ops: Inventory ---
  Future<Map<String, dynamic>> getInventoryBalances({
    required String token,
    required String company,
    String? godown,
    String? sku,
  });

  Future<Map<String, dynamic>> getInventoryMovements({
    required String token,
    required String company,
    String? godown,
    String? sku,
  });

  Future<Map<String, dynamic>> recordInventoryOpening({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> recordInventoryDamage({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> disposeInventoryDamage({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> rebuildCheckInventory({
    required String token,
    required String company,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> createPurchaseOrder({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> receivePurchaseOrder({
    required String token,
    required String company,
    required String purchaseOrderId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> createTransfer({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> shipTransfer({
    required String token,
    required String company,
    required String transferId,
    Map<String, dynamic> body = const {},
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> receiveTransfer({
    required String token,
    required String company,
    required String transferId,
    Map<String, dynamic> body = const {},
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> createCount({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> approveCount({
    required String token,
    required String company,
    required String countId,
    String? idempotencyKey,
  });

  // --- Ops: Orders & Pricing ---
  Future<Map<String, dynamic>> listOrders({
    required String token,
    required String company,
    String? party,
    String? status,
  });

  Future<Map<String, dynamic>> getOrder({
    required String token,
    required String company,
    required String orderId,
  });

  Future<Map<String, dynamic>> createOrder({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> submitOrder({
    required String token,
    required String company,
    required String orderId,
    int? expectedVersion,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> approveOrder({
    required String token,
    required String company,
    required String orderId,
    int? expectedVersion,
    Map<String, dynamic>? exceptionDecision,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> cancelOrderRemainder({
    required String token,
    required String company,
    required String orderId,
    int? expectedVersion,
    String? reason,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> setPrice({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> setDealerTerms({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  // --- Finance: Dispatch ---
  Future<Map<String, dynamic>> listDispatches({
    required String token,
    required String company,
    String? orderId,
    String? status,
  });

  Future<Map<String, dynamic>> createDispatch({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> recordDelivery({
    required String token,
    required String company,
    required String dispatchId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  // --- Finance: Invoices ---
  Future<Map<String, dynamic>> listInvoices({
    required String token,
    required String company,
    String? party,
    String? status,
  });

  Future<Map<String, dynamic>> createInvoice({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> linkInvoiceToDispatch({
    required String token,
    required String company,
    required String invoiceId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  // --- Finance: Payments ---
  Future<Map<String, dynamic>> listPayments({
    required String token,
    required String company,
    String? party,
  });

  Future<Map<String, dynamic>> recordPayment({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> allocatePayment({
    required String token,
    required String company,
    required String paymentId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  // --- Finance: Posting Jobs ---
  Future<Map<String, dynamic>> listPostingJobs({
    required String token,
    required String company,
    String? state,
  });

  Future<Map<String, dynamic>> preparePostingJob({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> approvePostingJob({
    required String token,
    required String company,
    required String jobId,
    int? expectedVersion,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> submitPostingJob({
    required String token,
    required String company,
    required String jobId,
    int? expectedVersion,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> reconcilePostingJob({
    required String token,
    required String company,
    required String jobId,
    String? idempotencyKey,
  });

  // --- Dealer ---
  Future<Map<String, dynamic>> createDealerInvite({
    required String token,
    required String company,
    required String partyCode,
    String? subject,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> acceptDealerInvite({
    required String token,
    required String inviteToken,
  });

  Future<Map<String, dynamic>> revokeDealerInvite({
    required String token,
    required String company,
    required String inviteId,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> assignSalesToDealer({
    required String token,
    required String company,
    required String subject,
    required String partyCode,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> revokeSalesFromDealer({
    required String token,
    required String company,
    required String subject,
    required String party,
    String? idempotencyKey,
  });

  Future<Map<String, dynamic>> getDealerCatalogueRaw({
    required String token,
    required String company,
  });

  Future<Map<String, dynamic>> listDealerOrders({
    required String token,
    required String company,
    String? party,
  });

  Future<Map<String, dynamic>> getDealerInvoice({
    required String token,
    required String company,
    required String invoiceId,
    String? view,
  });

  Future<Map<String, dynamic>> getDealerInvoiceExport({
    required String token,
    required String company,
    required String invoiceId,
  });

  Future<Map<String, dynamic>> getDealerInvoiceSlip({
    required String token,
    required String company,
    required String invoiceId,
  });

  Future<Map<String, dynamic>> repeatDealerOrder({
    required String token,
    required String company,
    required String orderId,
    String? idempotencyKey,
  });

  // --- Memberships ---
  Future<Map<String, dynamic>> listMemberships({
    required String token,
    required String company,
    String? role,
    bool? active,
  });

  Future<Map<String, dynamic>> grantMembership({
    required String token,
    required String company,
    required Map<String, dynamic> body,
  });

  Future<Map<String, dynamic>> updateMembership({
    required String token,
    required String company,
    required String membershipId,
    required Map<String, dynamic> body,
  });

  Future<Map<String, dynamic>> revokeMembership({
    required String token,
    required String company,
    required String membershipId,
  });
}

class DioPilotApiClient implements VyapaarApiClient {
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

  Map<String, String> _authHeaders(String token) => {
        'Authorization': 'Bearer $token',
      };

  Map<String, String> _mutatingHeaders(
    String token, {
    String? idempotencyKey,
    bool includeContentType = true,
  }) {
    return {
      'Authorization': 'Bearer $token',
      if (includeContentType) 'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey ?? _generateIdempotencyKey(),
    };
  }

  Map<String, dynamic> _companyQuery(
    String company, [
    Map<String, dynamic>? extra,
  ]) {
    final params = <String, dynamic>{'company': company};
    if (extra != null) {
      for (final entry in extra.entries) {
        final value = entry.value;
        if (value == null) continue;
        if (value is String && value.isEmpty) continue;
        params[entry.key] = value;
      }
    }
    return params;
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
        throw const PilotApiException(
          code: 'INVALID_RESPONSE',
          message: 'Server returned a non-JSON response.',
        );
      }
    }
    throw const PilotApiException(
      code: 'INVALID_RESPONSE',
      message: 'Server returned an empty or invalid response.',
    );
  }

  Future<Map<String, dynamic>> _getJson(
    String path, {
    String? token,
    Map<String, dynamic>? queryParameters,
  }) async {
    try {
      final response = await _dio.get<dynamic>(
        path,
        queryParameters: queryParameters,
        options: token != null ? Options(headers: _authHeaders(token)) : null,
      );
      return _parseJsonObject(response.data);
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  Future<Map<String, dynamic>> _postJson(
    String path, {
    required String token,
    required Map<String, dynamic> queryParameters,
    Map<String, dynamic> data = const {},
    String? idempotencyKey,
  }) async {
    try {
      final response = await _dio.post<dynamic>(
        path,
        queryParameters: queryParameters,
        data: data,
        options: Options(
          headers: _mutatingHeaders(token, idempotencyKey: idempotencyKey),
        ),
      );
      return _parseJsonObject(response.data);
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  Future<Map<String, dynamic>> _patchJson(
    String path, {
    required String token,
    required Map<String, dynamic> queryParameters,
    Map<String, dynamic> data = const {},
    String? idempotencyKey,
  }) async {
    try {
      final response = await _dio.patch<dynamic>(
        path,
        queryParameters: queryParameters,
        data: data,
        options: Options(
          headers: _mutatingHeaders(token, idempotencyKey: idempotencyKey),
        ),
      );
      return _parseJsonObject(response.data);
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  Future<Map<String, dynamic>> _deleteJson(
    String path, {
    required String token,
    required Map<String, dynamic> queryParameters,
    String? idempotencyKey,
  }) async {
    try {
      final response = await _dio.delete<dynamic>(
        path,
        queryParameters: queryParameters,
        options: Options(
          headers: _mutatingHeaders(
            token,
            idempotencyKey: idempotencyKey,
            includeContentType: false,
          ),
        ),
      );
      return _parseJsonObject(response.data);
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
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

  PilotApiException _mapDioError(DioException err) {
    final status = err.response?.statusCode;
    final data = _tryExtractErrorMap(err.response?.data);
    if (data != null) {
      final nestedRaw = data['error'];
      final nested = nestedRaw is Map ? Map<String, dynamic>.from(nestedRaw) : null;
      final code = (data['code'] ?? nested?['code'])?.toString();
      final message = (data['message'] ?? nested?['message'])?.toString();
      final requestId = (data['requestId'] ?? nested?['requestId'])?.toString();
      if (code != null && code.isNotEmpty && message != null && message.isNotEmpty) {
        return PilotApiException(
          code: code,
          message: message,
          statusCode: status,
          requestId: requestId,
        );
      }
    }

    if (status == 400) {
      return const PilotApiException(
        code: 'INVALID_REQUEST',
        message: 'The request was invalid. Please check your input.',
        statusCode: 400,
      );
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
        message: 'You do not have permission for this action.',
        statusCode: 403,
      );
    }
    if (status == 404) {
      return const PilotApiException(
        code: 'NOT_FOUND',
        message: 'The requested resource was not found.',
        statusCode: 404,
      );
    }
    if (status == 409) {
      return const PilotApiException(
        code: 'CONFLICT',
        message: 'Request conflicted with current state.',
        statusCode: 409,
      );
    }
    if (status == 422) {
      return const PilotApiException(
        code: 'VALIDATION_ERROR',
        message: 'The server could not process this request.',
        statusCode: 422,
      );
    }
    if (status == 503) {
      return const PilotApiException(
        code: 'UNAVAILABLE',
        message: 'The service is temporarily unavailable.',
        statusCode: 503,
      );
    }
    if (status != null && status >= 500) {
      return PilotApiException(
        code: 'SERVER_ERROR',
        message: 'An unexpected server error occurred.',
        statusCode: status,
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

  // --- Health ---

  @override
  Future<HealthStatus> getHealthLive() async {
    final json = await _getJson('/health/live');
    return HealthStatus.fromJson(json);
  }

  @override
  Future<HealthStatus> getHealthReady() async {
    final json = await _getJson('/health/ready');
    return HealthStatus.fromJson(json);
  }

  // --- Pilot ---

  @override
  Future<Map<String, dynamic>> publishFixtureBatch({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/fixture/batches',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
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
      queryParameters: _companyQuery(company),
    );
    return SyncStatus.fromJson(json);
  }

  @override
  Future<SyncAttemptsResponse> getSyncAttempts({
    required String token,
    required String company,
    int? limit,
  }) async {
    final json = await _getJson(
      '/v1/sync/attempts',
      token: token,
      queryParameters: _companyQuery(company, {
        if (limit != null) 'limit': limit,
      }),
    );
    return SyncAttemptsResponse.fromJson(json);
  }

  @override
  Future<DashboardSummary> getDashboard({
    required String token,
    required String company,
  }) async {
    final json = await _getJson(
      '/v1/dashboard',
      token: token,
      queryParameters: _companyQuery(company),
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
    final json = await _getJson(
      '/v1/stock',
      token: token,
      queryParameters: _companyQuery(company, {'yard': yard, 'sku': sku}),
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
      queryParameters: _companyQuery(company),
    );
    return BillsResponse.fromJson(json);
  }

  // --- Ops: Inventory ---

  @override
  Future<Map<String, dynamic>> getInventoryBalances({
    required String token,
    required String company,
    String? godown,
    String? sku,
  }) {
    return _getJson(
      '/v1/inventory/balances',
      token: token,
      queryParameters: _companyQuery(company, {'godown': godown, 'sku': sku}),
    );
  }

  @override
  Future<Map<String, dynamic>> getInventoryMovements({
    required String token,
    required String company,
    String? godown,
    String? sku,
  }) {
    return _getJson(
      '/v1/inventory/movements',
      token: token,
      queryParameters: _companyQuery(company, {'godown': godown, 'sku': sku}),
    );
  }

  @override
  Future<Map<String, dynamic>> recordInventoryOpening({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/inventory/opening',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> recordInventoryDamage({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/inventory/damage',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> disposeInventoryDamage({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/inventory/dispose-damage',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> rebuildCheckInventory({
    required String token,
    required String company,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/inventory/rebuild-check',
      token: token,
      queryParameters: _companyQuery(company),
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> createPurchaseOrder({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/purchase-orders',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> receivePurchaseOrder({
    required String token,
    required String company,
    required String purchaseOrderId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/purchase-orders/${Uri.encodeComponent(purchaseOrderId)}/receipts',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> createTransfer({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/transfers',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> shipTransfer({
    required String token,
    required String company,
    required String transferId,
    Map<String, dynamic> body = const {},
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/transfers/${Uri.encodeComponent(transferId)}/ship',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> receiveTransfer({
    required String token,
    required String company,
    required String transferId,
    Map<String, dynamic> body = const {},
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/transfers/${Uri.encodeComponent(transferId)}/receive',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> createCount({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/counts',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> approveCount({
    required String token,
    required String company,
    required String countId,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/counts/${Uri.encodeComponent(countId)}/approve',
      token: token,
      queryParameters: _companyQuery(company),
      idempotencyKey: idempotencyKey,
    );
  }

  // --- Ops: Orders & Pricing ---

  @override
  Future<Map<String, dynamic>> listOrders({
    required String token,
    required String company,
    String? party,
    String? status,
  }) {
    return _getJson(
      '/v1/orders',
      token: token,
      queryParameters: _companyQuery(company, {'party': party, 'status': status}),
    );
  }

  @override
  Future<Map<String, dynamic>> getOrder({
    required String token,
    required String company,
    required String orderId,
  }) {
    return _getJson(
      '/v1/orders/${Uri.encodeComponent(orderId)}',
      token: token,
      queryParameters: _companyQuery(company),
    );
  }

  @override
  Future<Map<String, dynamic>> createOrder({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/orders',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> submitOrder({
    required String token,
    required String company,
    required String orderId,
    int? expectedVersion,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/orders/${Uri.encodeComponent(orderId)}/submit',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        if (expectedVersion != null) 'expectedVersion': expectedVersion,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> approveOrder({
    required String token,
    required String company,
    required String orderId,
    int? expectedVersion,
    Map<String, dynamic>? exceptionDecision,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/orders/${Uri.encodeComponent(orderId)}/approve',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        if (expectedVersion != null) 'expectedVersion': expectedVersion,
        if (exceptionDecision != null) 'exceptionDecision': exceptionDecision,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> cancelOrderRemainder({
    required String token,
    required String company,
    required String orderId,
    int? expectedVersion,
    String? reason,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/orders/${Uri.encodeComponent(orderId)}/cancel-remainder',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        if (expectedVersion != null) 'expectedVersion': expectedVersion,
        if (reason != null) 'reason': reason,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> setPrice({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/pricing',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> setDealerTerms({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dealer-terms',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  // --- Finance: Dispatch ---

  @override
  Future<Map<String, dynamic>> listDispatches({
    required String token,
    required String company,
    String? orderId,
    String? status,
  }) {
    return _getJson(
      '/v1/dispatches',
      token: token,
      queryParameters: _companyQuery(company, {
        'orderId': orderId,
        'status': status,
      }),
    );
  }

  @override
  Future<Map<String, dynamic>> createDispatch({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dispatches',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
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
    return createDispatch(
      token: token,
      company: company,
      body: {
        'vehicleNo': vehicleNo,
        'grossKg': grossKg,
        'tareKg': tareKg,
        'lines': lines,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> recordDelivery({
    required String token,
    required String company,
    required String dispatchId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dispatches/${Uri.encodeComponent(dispatchId)}/deliveries',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  // --- Finance: Invoices ---

  @override
  Future<Map<String, dynamic>> listInvoices({
    required String token,
    required String company,
    String? party,
    String? status,
  }) {
    return _getJson(
      '/v1/invoices',
      token: token,
      queryParameters: _companyQuery(company, {'party': party, 'status': status}),
    );
  }

  @override
  Future<Map<String, dynamic>> createInvoice({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/invoices',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> linkInvoiceToDispatch({
    required String token,
    required String company,
    required String invoiceId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/invoices/${Uri.encodeComponent(invoiceId)}/links',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  // --- Finance: Payments ---

  @override
  Future<Map<String, dynamic>> listPayments({
    required String token,
    required String company,
    String? party,
  }) {
    return _getJson(
      '/v1/payments',
      token: token,
      queryParameters: _companyQuery(company, {'party': party}),
    );
  }

  @override
  Future<Map<String, dynamic>> recordPayment({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/payments',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> allocatePayment({
    required String token,
    required String company,
    required String paymentId,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/payments/${Uri.encodeComponent(paymentId)}/allocations',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  // --- Finance: Posting Jobs ---

  @override
  Future<Map<String, dynamic>> listPostingJobs({
    required String token,
    required String company,
    String? state,
  }) {
    return _getJson(
      '/v1/posting-jobs',
      token: token,
      queryParameters: _companyQuery(company, {'state': state}),
    );
  }

  @override
  Future<Map<String, dynamic>> preparePostingJob({
    required String token,
    required String company,
    required Map<String, dynamic> body,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/posting-jobs',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> approvePostingJob({
    required String token,
    required String company,
    required String jobId,
    int? expectedVersion,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/posting-jobs/${Uri.encodeComponent(jobId)}/approve',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        if (expectedVersion != null) 'expectedVersion': expectedVersion,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> submitPostingJob({
    required String token,
    required String company,
    required String jobId,
    int? expectedVersion,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/posting-jobs/${Uri.encodeComponent(jobId)}/submit',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        if (expectedVersion != null) 'expectedVersion': expectedVersion,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> reconcilePostingJob({
    required String token,
    required String company,
    required String jobId,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/posting-jobs/${Uri.encodeComponent(jobId)}/reconcile',
      token: token,
      queryParameters: _companyQuery(company),
      idempotencyKey: idempotencyKey,
    );
  }

  // --- Dealer ---

  @override
  Future<Map<String, dynamic>> createDealerInvite({
    required String token,
    required String company,
    required String partyCode,
    String? subject,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dealer/invites',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        'partyCode': partyCode,
        if (subject != null) 'subject': subject,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> acceptDealerInvite({
    required String token,
    required String inviteToken,
  }) async {
    try {
      final response = await _dio.post<dynamic>(
        '/v1/dealer/invites/accept',
        data: {'token': inviteToken},
        options: Options(headers: _authHeaders(token)),
      );
      return _parseJsonObject(response.data);
    } on DioException catch (err) {
      throw _mapDioError(err);
    }
  }

  @override
  Future<Map<String, dynamic>> revokeDealerInvite({
    required String token,
    required String company,
    required String inviteId,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dealer/invites/${Uri.encodeComponent(inviteId)}/revoke',
      token: token,
      queryParameters: _companyQuery(company),
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> assignSalesToDealer({
    required String token,
    required String company,
    required String subject,
    required String partyCode,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dealer/sales-assignments',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        'subject': subject,
        'partyCode': partyCode,
      },
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> revokeSalesFromDealer({
    required String token,
    required String company,
    required String subject,
    required String party,
    String? idempotencyKey,
  }) {
    return _deleteJson(
      '/v1/dealer/sales-assignments',
      token: token,
      queryParameters: _companyQuery(company, {
        'subject': subject,
        'party': party,
      }),
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> getDealerCatalogueRaw({
    required String token,
    required String company,
  }) {
    return _getJson(
      '/v1/dealer/catalogue',
      token: token,
      queryParameters: _companyQuery(company),
    );
  }

  @override
  Future<List<DealerCatalogueItem>> fetchDealerCatalogue({
    required String token,
    required String company,
  }) async {
    final json = await getDealerCatalogueRaw(
      token: token,
      company: company,
    );
    return parseDealerCatalogueItems(json);
  }

  @override
  Future<Map<String, dynamic>> listDealerOrders({
    required String token,
    required String company,
    String? party,
  }) {
    return _getJson(
      '/v1/dealer/orders',
      token: token,
      queryParameters: _companyQuery(company, {'party': party}),
    );
  }

  @override
  Future<Map<String, dynamic>> getDealerInvoice({
    required String token,
    required String company,
    required String invoiceId,
    String? view,
  }) {
    return _getJson(
      '/v1/dealer/invoices/${Uri.encodeComponent(invoiceId)}',
      token: token,
      queryParameters: _companyQuery(company, {'view': view}),
    );
  }

  @override
  Future<Map<String, dynamic>> getDealerInvoiceExport({
    required String token,
    required String company,
    required String invoiceId,
  }) {
    return _getJson(
      '/v1/dealer/invoices/${Uri.encodeComponent(invoiceId)}/export',
      token: token,
      queryParameters: _companyQuery(company),
    );
  }

  @override
  Future<Map<String, dynamic>> getDealerInvoiceSlip({
    required String token,
    required String company,
    required String invoiceId,
  }) {
    return _getJson(
      '/v1/dealer/invoices/${Uri.encodeComponent(invoiceId)}/slip',
      token: token,
      queryParameters: _companyQuery(company),
    );
  }

  @override
  Future<Map<String, dynamic>> repeatDealerOrder({
    required String token,
    required String company,
    required String orderId,
    String? idempotencyKey,
  }) {
    return _postJson(
      '/v1/dealer/orders/repeat',
      token: token,
      queryParameters: _companyQuery(company),
      data: {'orderId': orderId},
      idempotencyKey: idempotencyKey,
    );
  }

  @override
  Future<Map<String, dynamic>> listMemberships({
    required String token,
    required String company,
    String? role,
    bool? active,
  }) {
    return _getJson(
      '/v1/memberships',
      token: token,
      queryParameters: _companyQuery(company, {
        if (role != null && role.isNotEmpty) 'role': role,
        if (active != null) 'active': active.toString(),
      }),
    );
  }

  @override
  Future<Map<String, dynamic>> grantMembership({
    required String token,
    required String company,
    required Map<String, dynamic> body,
  }) {
    return _postJson(
      '/v1/memberships',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
    );
  }

  @override
  Future<Map<String, dynamic>> updateMembership({
    required String token,
    required String company,
    required String membershipId,
    required Map<String, dynamic> body,
  }) {
    return _patchJson(
      '/v1/memberships/${Uri.encodeComponent(membershipId)}',
      token: token,
      queryParameters: _companyQuery(company),
      data: body,
    );
  }

  @override
  Future<Map<String, dynamic>> revokeMembership({
    required String token,
    required String company,
    required String membershipId,
  }) {
    return _deleteJson(
      '/v1/memberships/${Uri.encodeComponent(membershipId)}',
      token: token,
      queryParameters: _companyQuery(company),
    );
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
    String godown = 'A',
    String? idempotencyKey,
  }) async {
    final trimmedParty = partyCode.trim();
    final trimmedGodown = godown.trim();
    final json = await _postJson(
      '/v1/dealer/orders',
      token: token,
      queryParameters: _companyQuery(company),
      data: {
        if (trimmedParty.isNotEmpty) 'partyCode': trimmedParty,
        if (trimmedGodown.isNotEmpty) 'godown': trimmedGodown,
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

List<DealerCatalogueItem> parseDealerCatalogueItems(Map<String, dynamic> json) {
  final rawItems = json['items'] as List<dynamic>? ?? const [];
  final items = <DealerCatalogueItem>[];
  for (final entry in rawItems) {
    final m = Map<String, dynamic>.from(entry as Map);
    final rate = m['rate'];
    if (rate == null) continue;
    final sku = (m['sku'] as String?) ?? '';
    items.add(
      DealerCatalogueItem(
        brand: (m['brand'] as String?) ?? 'General',
        grade: (m['grade'] as String?) ?? (m['category'] as String?) ?? '',
        diameterMm: _parseDiameterMm(m, sku),
        sku: sku,
        unit: (m['unit'] as String?) ?? 'unit',
        rate: rate.toString(),
      ),
    );
  }
  return items;
}

int _parseDiameterMm(Map<String, dynamic> m, String sku) {
  final raw = m['diameterMm'];
  if (raw is int) return raw;
  final parsed = int.tryParse(raw?.toString() ?? '');
  if (parsed != null) return parsed;
  final trailing = RegExp(r'(?:^|[^0-9])(\d{1,3})$').firstMatch(sku.trim());
  if (trailing != null) return int.tryParse(trailing.group(1)!) ?? 0;
  return 0;
}
