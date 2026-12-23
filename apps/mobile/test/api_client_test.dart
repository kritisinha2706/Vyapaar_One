import 'dart:convert';
import 'dart:typed_data';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:vyapaar_mobile/api_client.dart';
import 'package:vyapaar_mobile/models.dart';

class _StubAdapter implements HttpClientAdapter {
  _StubAdapter(this._handler);

  final ResponseBody Function(RequestOptions options) _handler;
  RequestOptions? lastRequest;

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    lastRequest = options;
    return _handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody _jsonResponse(int statusCode, Map<String, dynamic> body) {
  return ResponseBody.fromString(
    jsonEncode(body),
    statusCode,
    headers: {
      Headers.contentTypeHeader: ['application/json'],
    },
  );
}

void main() {
  test('getDashboard sends bearer header and company query and parses payload', () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {
          'meta': {
            'company': 'SS-DEMO',
            'batch': 'DEMO-001',
            'cutoff': '2026-12-23T05:00:00Z',
            'date': '2026-12-23',
            'stale': false,
            'fixture': true,
          },
          'sales': '180000.00',
          'purchases': '125000.00',
          'outstanding': '120000.00',
          'overdue': '60000.00',
          'unknownDue': '20000.00',
        }));

    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = adapter;
    final client = DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);

    final summary = await client.getDashboard(
      token: 'fixture-owner',
      company: 'SS-DEMO',
    );

    expect(adapter.lastRequest?.path, '/v1/dashboard');
    expect(adapter.lastRequest?.queryParameters, {'company': 'SS-DEMO'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(summary.outstanding, '120000.00');
    expect(summary.meta.batch, 'DEMO-001');
  });

  test('maps 409 NO_SNAPSHOT and 403 FORBIDDEN into PilotApiException', () async {
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'));
    final client = DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);

    dio.httpClientAdapter = _StubAdapter((_) => _jsonResponse(409, {
          'code': 'NO_SNAPSHOT',
          'message': 'No snapshot published.',
          'requestId': 'req-1',
        }));
    await expectLater(
      client.getSyncStatus(token: 'fixture-owner', company: 'OTHER-CO'),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'NO_SNAPSHOT')
            .having((e) => e.statusCode, 'statusCode', 409),
      ),
    );

    dio.httpClientAdapter = _StubAdapter((_) => _jsonResponse(403, {
          'code': 'FORBIDDEN',
          'message': 'Access denied.',
          'requestId': 'req-2',
        }));
    await expectLater(
      client.getDashboard(token: 'fixture-disabled', company: 'SS-DEMO'),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'FORBIDDEN')
            .having((e) => e.statusCode, 'statusCode', 403),
      ),
    );
  });

  test('submitDispatch sends POST with Authorization, company, and Idempotency-Key',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(201, {
          'dispatch': {'id': 'dsp-42', 'vehicleNo': 'MH-12-AB-1234'},
        }));
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = adapter;
    final client = DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);

    final result = await client.submitDispatch(
      token: 'fixture-owner',
      company: 'SS-DEMO',
      vehicleNo: 'MH-12-AB-1234',
      grossKg: '1500',
      tareKg: '500',
      lines: const [
        {'sku': 'T12', 'qty': '1000', 'unit': 'kg'},
      ],
      idempotencyKey: 'idem-dsp-1',
    );

    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/dispatches');
    expect(adapter.lastRequest?.queryParameters, {'company': 'SS-DEMO'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'idem-dsp-1');
    expect(adapter.lastRequest?.data['vehicleNo'], 'MH-12-AB-1234');
    expect((result['dispatch'] as Map<String, dynamic>)['id'], 'dsp-42');
  });

  test('fetchDealerCatalogue parses backend items and maps errors', () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {
          'company': 'SS-DEMO',
          'items': [
            {
              'sku': 'T12',
              'brand': 'Demo Steel',
              'category': 'TMT',
              'unit': 'kg',
              'rate': '62.00',
              'priceVersion': 1,
            },
            {
              'sku': 'C50',
              'brand': 'Demo Cement',
              'category': 'OPC',
              'unit': 'bag',
              'rate': '380.00',
              'priceVersion': 1,
            },
          ],
        }));
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = adapter;
    final client = DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);

    final items = await client.fetchDealerCatalogue(
      token: 'fixture-owner',
      company: 'SS-DEMO',
    );

    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/dealer/catalogue');
    expect(adapter.lastRequest?.queryParameters, {'company': 'SS-DEMO'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(items.length, 2);
    expect(items[0].sku, 'T12');
    expect(items[0].brand, 'Demo Steel');
    expect(items[0].grade, 'TMT');
    expect(items[0].diameterMm, 12);
    expect(items[0].rate, '62.00');
    expect(items[1].sku, 'C50');
    expect(items[1].rate, '380.00');
  });

  test('submitDealerOrder posts order with Idempotency-Key and returns server ref',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(201, {
          'order': {'id': 'ord-99', 'number': 'SO-2026-0099'},
        }));
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
      ..httpClientAdapter = adapter;
    final client = DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);

    final ref = await client.submitDealerOrder(
      token: 'fixture-owner',
      company: 'SS-DEMO',
      partyCode: 'D01',
      lines: const [
        {'sku': 'T12', 'qty': '10', 'unit': 'kg'},
      ],
      shipToAddress: 'Plot 7, MIDC',
      requestedDate: '2026-12-30',
      freightPayer: 'To-pay (dealer)',
      idempotencyKey: 'idem-ord-99',
    );

    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/orders');
    expect(adapter.lastRequest?.queryParameters, {'company': 'SS-DEMO'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'idem-ord-99');
    expect(adapter.lastRequest?.data['partyCode'], 'D01');
    expect(ref, 'SO-2026-0099');

    // Verify nested error mapping on POST failure.
    dio.httpClientAdapter = _StubAdapter((_) => _jsonResponse(422, {
          'error': {
            'code': 'CREDIT_BLOCKED',
            'message': 'Credit limit exceeded.',
          },
          'requestId': 'req-ord-err',
        }));
    await expectLater(
      client.submitDealerOrder(
        token: 'fixture-owner',
        company: 'SS-DEMO',
        partyCode: 'D01',
        lines: const [],
        shipToAddress: 'Plot 7',
        requestedDate: '2026-12-30',
        freightPayer: 'To-pay',
      ),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'CREDIT_BLOCKED')
            .having((e) => e.statusCode, 'statusCode', 422)
            .having((e) => e.requestId, 'requestId', 'req-ord-err'),
      ),
    );
  });
}
