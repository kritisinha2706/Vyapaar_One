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

ResponseBody _textResponse(int statusCode, String body,
    {String contentType = 'text/html'}) {
  return ResponseBody.fromString(
    body,
    statusCode,
    headers: {
      Headers.contentTypeHeader: [contentType],
    },
  );
}

DioPilotApiClient _makeClient(_StubAdapter adapter) {
  final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'))
    ..httpClientAdapter = adapter;
  return DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);
}

void main() {
  test('getDashboard sends bearer header and company query and parses payload',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {
          'meta': {
            'company': 'VYAPAAR-01',
            'batch': 'INPROD-001',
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

    final client = _makeClient(adapter);
    final summary = await client.getDashboard(
      token: 'fixture-owner',
      company: 'VYAPAAR-01',
    );

    expect(adapter.lastRequest?.path, '/v1/dashboard');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(summary.outstanding, '120000.00');
    expect(summary.meta.batch, 'INPROD-001');
  });

  test('health endpoints call /health/live and /health/ready without auth',
      () async {
    final adapter = _StubAdapter((req) {
      if (req.path == '/health/live') {
        return _jsonResponse(200, {'status': 'ok'});
      }
      return _jsonResponse(200, {'status': 'ready'});
    });
    final client = _makeClient(adapter);

    final live = await client.getHealthLive();
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/health/live');
    expect(adapter.lastRequest?.headers['Authorization'], isNull);
    expect(live.isOk, isTrue);

    final ready = await client.getHealthReady();
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/health/ready');
    expect(ready.status, 'ready');
  });

  test('pilot routes cover fixture batches and sync attempts', () async {
    final adapter = _StubAdapter((req) {
      if (req.path == '/v1/sync/attempts') {
        return _jsonResponse(200, {
          'company': 'VYAPAAR-01',
          'items': [
            {'id': 'att-1', 'status': 'SUCCEEDED', 'batch': 'INPROD-001'},
          ],
        });
      }
      return _jsonResponse(200, {'ok': true});
    });
    final client = _makeClient(adapter);

    await client.publishFixtureBatch(
      token: 'fixture-importer',
      company: 'VYAPAAR-01',
      body: {'batch': 'INPROD-002'},
      idempotencyKey: 'idem-batch-1',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/fixture/batches');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'idem-batch-1');

    final attempts = await client.getSyncAttempts(
      token: 'fixture-owner',
      company: 'VYAPAAR-01',
      limit: 10,
    );
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/sync/attempts');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'limit': 10,
    });
    expect(attempts.company, 'VYAPAAR-01');
    expect(attempts.items.single.id, 'att-1');
  });

  test('maps 409 NO_SNAPSHOT, 403 FORBIDDEN, and non-JSON errors safely',
      () async {
    final dio = Dio(BaseOptions(baseUrl: 'http://localhost:3000'));
    final client = DioPilotApiClient(baseUrl: 'http://localhost:3000', dio: dio);

    dio.httpClientAdapter = _StubAdapter((_) => _jsonResponse(409, {
          'code': 'NO_SNAPSHOT',
          'message': 'No snapshot published.',
          'requestId': 'req-1',
        }));
    await expectLater(
      client.getSyncStatus(token: 'fixture-owner', company: 'MERIDIAN-02'),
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
      client.getDashboard(token: 'fixture-disabled', company: 'VYAPAAR-01'),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'FORBIDDEN')
            .having((e) => e.statusCode, 'statusCode', 403),
      ),
    );

    // Non-JSON HTML error page must not throw FormatException/TypeError.
    dio.httpClientAdapter =
        _StubAdapter((_) => _textResponse(503, '<html>Bad Gateway</html>'));
    await expectLater(
      client.getHealthReady(),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'UNAVAILABLE')
            .having((e) => e.statusCode, 'statusCode', 503),
      ),
    );

    // Non-JSON 200 body must throw PilotApiException(INVALID_RESPONSE).
    dio.httpClientAdapter = _StubAdapter(
        (_) => _textResponse(200, 'not-json', contentType: 'text/plain'));
    await expectLater(
      client.getInventoryBalances(token: 'fixture-owner', company: 'VYAPAAR-01'),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'INVALID_RESPONSE'),
      ),
    );

    // Raw JSON string error response should still parse code/message/requestId.
    dio.httpClientAdapter = _StubAdapter((_) => _textResponse(
          422,
          jsonEncode({
            'code': 'BAD_STATE',
            'message': 'Cannot transition order.',
            'requestId': 'req-str-1',
          }),
          contentType: 'text/plain',
        ));
    await expectLater(
      client.approveOrder(
        token: 'fixture-owner',
        company: 'VYAPAAR-01',
        orderId: 'ord-1',
      ),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'BAD_STATE')
            .having((e) => e.statusCode, 'statusCode', 422)
            .having((e) => e.requestId, 'requestId', 'req-str-1'),
      ),
    );
  });

  test('ops inventory routes send exact paths, methods, company query, and idempotency',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {'ok': true}));
    final client = _makeClient(adapter);

    await client.getInventoryBalances(
      token: 't',
      company: 'VYAPAAR-01',
      godown: 'Y1',
      sku: 'T12',
    );
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/inventory/balances');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'godown': 'Y1',
      'sku': 'T12',
    });

    await client.getInventoryMovements(
      token: 't',
      company: 'VYAPAAR-01',
      godown: 'Y1',
    );
    expect(adapter.lastRequest?.path, '/v1/inventory/movements');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'godown': 'Y1',
    });

    await client.recordInventoryOpening(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'sku': 'T12', 'qty': '100'},
      idempotencyKey: 'k-open',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/inventory/opening');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'k-open');

    await client.recordInventoryDamage(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'sku': 'T12', 'qty': '2'},
    );
    expect(adapter.lastRequest?.path, '/v1/inventory/damage');
    expect(adapter.lastRequest?.headers['Idempotency-Key'], isNotEmpty);

    await client.disposeInventoryDamage(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'sku': 'T12', 'qty': '1'},
    );
    expect(adapter.lastRequest?.path, '/v1/inventory/dispose-damage');

    await client.rebuildCheckInventory(token: 't', company: 'VYAPAAR-01');
    expect(adapter.lastRequest?.path, '/v1/inventory/rebuild-check');

    await client.createPurchaseOrder(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'supplier': 'SUP-1'},
    );
    expect(adapter.lastRequest?.path, '/v1/purchase-orders');

    await client.receivePurchaseOrder(
      token: 't',
      company: 'VYAPAAR-01',
      purchaseOrderId: 'po/1',
      body: {'qty': '10'},
    );
    expect(adapter.lastRequest?.path, '/v1/purchase-orders/po%2F1/receipts');

    await client.createTransfer(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'from': 'Y1', 'to': 'Y2'},
    );
    expect(adapter.lastRequest?.path, '/v1/transfers');

    await client.shipTransfer(
      token: 't',
      company: 'VYAPAAR-01',
      transferId: 'tr-1',
    );
    expect(adapter.lastRequest?.path, '/v1/transfers/tr-1/ship');

    await client.receiveTransfer(
      token: 't',
      company: 'VYAPAAR-01',
      transferId: 'tr-1',
    );
    expect(adapter.lastRequest?.path, '/v1/transfers/tr-1/receive');

    await client.createCount(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'godown': 'Y1'},
    );
    expect(adapter.lastRequest?.path, '/v1/counts');

    await client.approveCount(
      token: 't',
      company: 'VYAPAAR-01',
      countId: 'cnt-1',
    );
    expect(adapter.lastRequest?.path, '/v1/counts/cnt-1/approve');
  });

  test('ops order and pricing routes support exceptionDecision and versions',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {'ok': true}));
    final client = _makeClient(adapter);

    await client.listOrders(
      token: 't',
      company: 'VYAPAAR-01',
      party: 'D01',
      status: 'SUBMITTED',
    );
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/orders');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'party': 'D01',
      'status': 'SUBMITTED',
    });

    await client.getOrder(
      token: 't',
      company: 'VYAPAAR-01',
      orderId: 'ord-1',
    );
    expect(adapter.lastRequest?.path, '/v1/orders/ord-1');

    await client.submitOrder(
      token: 't',
      company: 'VYAPAAR-01',
      orderId: 'ord-1',
      expectedVersion: 1,
      idempotencyKey: 'k-sub',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/orders/ord-1/submit');
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'k-sub');
    expect(adapter.lastRequest?.data, {'expectedVersion': 1});

    await client.approveOrder(
      token: 't',
      company: 'VYAPAAR-01',
      orderId: 'ord-1',
      expectedVersion: 2,
      exceptionDecision: {'action': 'OVERRIDE', 'reason': 'Approved by owner'},
      idempotencyKey: 'k-app',
    );
    expect(adapter.lastRequest?.path, '/v1/orders/ord-1/approve');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'k-app');
    expect(adapter.lastRequest?.data, {
      'expectedVersion': 2,
      'exceptionDecision': {'action': 'OVERRIDE', 'reason': 'Approved by owner'},
    });

    await client.cancelOrderRemainder(
      token: 't',
      company: 'VYAPAAR-01',
      orderId: 'ord-1',
      expectedVersion: 3,
      reason: 'Short supply',
    );
    expect(adapter.lastRequest?.path, '/v1/orders/ord-1/cancel-remainder');
    expect(adapter.lastRequest?.data, {
      'expectedVersion': 3,
      'reason': 'Short supply',
    });

    await client.setPrice(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'sku': 'T12', 'rate': '65.00'},
    );
    expect(adapter.lastRequest?.path, '/v1/pricing');

    await client.setDealerTerms(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'partyCode': 'D01', 'creditLimit': '500000.00'},
    );
    expect(adapter.lastRequest?.path, '/v1/dealer-terms');
  });

  test('finance routes cover dispatches, invoices, payments, and posting jobs',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {'ok': true}));
    final client = _makeClient(adapter);

    await client.listDispatches(
      token: 't',
      company: 'VYAPAAR-01',
      orderId: 'ord-1',
      status: 'DISPATCHED',
    );
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/dispatches');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'orderId': 'ord-1',
      'status': 'DISPATCHED',
    });

    await client.recordDelivery(
      token: 't',
      company: 'VYAPAAR-01',
      dispatchId: 'dsp-1',
      body: {'receivedBy': 'Store'},
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/dispatches/dsp-1/deliveries');

    await client.listInvoices(
      token: 't',
      company: 'VYAPAAR-01',
      party: 'D01',
      status: 'OPEN',
    );
    expect(adapter.lastRequest?.path, '/v1/invoices');

    await client.createInvoice(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'partyCode': 'D01'},
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/invoices');

    await client.linkInvoiceToDispatch(
      token: 't',
      company: 'VYAPAAR-01',
      invoiceId: 'inv-1',
      body: {'dispatchId': 'dsp-1'},
    );
    expect(adapter.lastRequest?.path, '/v1/invoices/inv-1/links');

    await client.listPayments(
      token: 't',
      company: 'VYAPAAR-01',
      party: 'D01',
    );
    expect(adapter.lastRequest?.path, '/v1/payments');

    await client.recordPayment(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'amount': '5000.00'},
      idempotencyKey: 'k-pay',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/payments');
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'k-pay');

    await client.allocatePayment(
      token: 't',
      company: 'VYAPAAR-01',
      paymentId: 'pay-1',
      body: {'invoiceId': 'inv-1', 'amount': '5000.00'},
    );
    expect(adapter.lastRequest?.path, '/v1/payments/pay-1/allocations');

    await client.listPostingJobs(
      token: 't',
      company: 'VYAPAAR-01',
      state: 'PREPARED',
    );
    expect(adapter.lastRequest?.path, '/v1/posting-jobs');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'state': 'PREPARED',
    });

    await client.preparePostingJob(
      token: 't',
      company: 'VYAPAAR-01',
      body: {'invoiceId': 'inv-1'},
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/posting-jobs');

    await client.approvePostingJob(
      token: 't',
      company: 'VYAPAAR-01',
      jobId: 'job-1',
      expectedVersion: 1,
    );
    expect(adapter.lastRequest?.path, '/v1/posting-jobs/job-1/approve');
    expect(adapter.lastRequest?.data, {'expectedVersion': 1});

    await client.submitPostingJob(
      token: 't',
      company: 'VYAPAAR-01',
      jobId: 'job-1',
      expectedVersion: 2,
    );
    expect(adapter.lastRequest?.path, '/v1/posting-jobs/job-1/submit');
    expect(adapter.lastRequest?.data, {'expectedVersion': 2});

    await client.reconcilePostingJob(
      token: 't',
      company: 'VYAPAAR-01',
      jobId: 'job-1',
    );
    expect(adapter.lastRequest?.path, '/v1/posting-jobs/job-1/reconcile');
  });

  test('dealer routes cover invites, assignments DELETE, orders, invoices, and repeat',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {'ok': true}));
    final client = _makeClient(adapter);

    await client.createDealerInvite(
      token: 't',
      company: 'VYAPAAR-01',
      partyCode: 'D01',
      subject: 'dealer-1',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/dealer/invites');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.data, {
      'partyCode': 'D01',
      'subject': 'dealer-1',
    });

    await client.revokeDealerInvite(
      token: 't',
      company: 'VYAPAAR-01',
      inviteId: 'inv-1',
    );
    expect(adapter.lastRequest?.path, '/v1/dealer/invites/inv-1/revoke');

    await client.acceptDealerInvite(
      token: 'dealer-user-jwt',
      inviteToken: 'invite-secret-code',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/dealer/invites/accept');
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer dealer-user-jwt');
    expect(adapter.lastRequest?.data, {'token': 'invite-secret-code'});
    expect(adapter.lastRequest?.headers['Idempotency-Key'], isNull);

    await client.assignSalesToDealer(
      token: 't',
      company: 'VYAPAAR-01',
      subject: 'sales-1',
      partyCode: 'D01',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/dealer/sales-assignments');

    await client.revokeSalesFromDealer(
      token: 't',
      company: 'VYAPAAR-01',
      subject: 'sales-1',
      party: 'D01',
      idempotencyKey: 'k-del',
    );
    expect(adapter.lastRequest?.method, 'DELETE');
    expect(adapter.lastRequest?.path, '/v1/dealer/sales-assignments');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'subject': 'sales-1',
      'party': 'D01',
    });
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'k-del');

    await client.listDealerOrders(
      token: 't',
      company: 'VYAPAAR-01',
      party: 'D01',
    );
    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/dealer/orders');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'party': 'D01',
    });

    await client.getDealerInvoice(
      token: 't',
      company: 'VYAPAAR-01',
      invoiceId: 'dinv-1',
      view: 'summary',
    );
    expect(adapter.lastRequest?.path, '/v1/dealer/invoices/dinv-1');
    expect(adapter.lastRequest?.queryParameters, {
      'company': 'VYAPAAR-01',
      'view': 'summary',
    });

    await client.getDealerInvoiceExport(
      token: 't',
      company: 'VYAPAAR-01',
      invoiceId: 'dinv-1',
    );
    expect(adapter.lastRequest?.path, '/v1/dealer/invoices/dinv-1/export');

    await client.getDealerInvoiceSlip(
      token: 't',
      company: 'VYAPAAR-01',
      invoiceId: 'dinv-1',
    );
    expect(adapter.lastRequest?.path, '/v1/dealer/invoices/dinv-1/slip');

    await client.repeatDealerOrder(
      token: 't',
      company: 'VYAPAAR-01',
      orderId: 'ord-1',
    );
    expect(adapter.lastRequest?.method, 'POST');
    expect(adapter.lastRequest?.path, '/v1/dealer/orders/repeat');
    expect(adapter.lastRequest?.data, {'orderId': 'ord-1'});
  });

  test('submitDispatch sends POST with Authorization, company, and Idempotency-Key',
      () async {
    final adapter = _StubAdapter((_) => _jsonResponse(201, {
          'dispatch': {'id': 'dsp-42', 'vehicleNo': 'MH-12-AB-1234'},
        }));
    final client = _makeClient(adapter);

    final result = await client.submitDispatch(
      token: 'fixture-owner',
      company: 'VYAPAAR-01',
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
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(adapter.lastRequest?.headers['Idempotency-Key'], 'idem-dsp-1');
    expect(adapter.lastRequest?.data['vehicleNo'], 'MH-12-AB-1234');
    expect((result['dispatch'] as Map<String, dynamic>)['id'], 'dsp-42');
  });

  test('fetchDealerCatalogue parses backend items and maps errors', () async {
    final adapter = _StubAdapter((_) => _jsonResponse(200, {
          'company': 'VYAPAAR-01',
          'items': [
            {
              'sku': 'T12',
              'brand': 'VyapaarOne Core',
              'category': 'TMT',
              'unit': 'kg',
              'rate': '62.00',
              'priceVersion': 1,
            },
            {
              'sku': 'C50',
              'brand': 'VyapaarOne Supply',
              'category': 'OPC',
              'unit': 'bag',
              'rate': '380.00',
              'priceVersion': 1,
            },
          ],
        }));
    final client = _makeClient(adapter);

    final items = await client.fetchDealerCatalogue(
      token: 'fixture-owner',
      company: 'VYAPAAR-01',
    );

    expect(adapter.lastRequest?.method, 'GET');
    expect(adapter.lastRequest?.path, '/v1/dealer/catalogue');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
    expect(adapter.lastRequest?.headers['Authorization'], 'Bearer fixture-owner');
    expect(items.length, 2);
    expect(items[0].sku, 'T12');
    expect(items[0].brand, 'VyapaarOne Core');
    expect(items[0].grade, 'TMT');
    expect(items[0].diameterMm, 12);
    expect(items[0].rate, '62.00');
    expect(items[1].sku, 'C50');
    expect(items[1].rate, '380.00');

    // Trailing diameter only (SHY-550D-10 -> 10, not 55010).
    final parsed = parseDealerCatalogueItems({
      'items': [
        {'sku': 'SHY-550D-10', 'brand': 'Shyam', 'category': 'Fe550D', 'unit': 'MT', 'rate': '60000'},
      ],
    });
    expect(parsed.single.diameterMm, 10);
  });

  test('bare 409 maps to CONFLICT and empty partyCode/godown are omitted on dealer order',
      () async {
    final adapter = _StubAdapter((_) => ResponseBody.fromString('conflict', 409));
    final client = _makeClient(adapter);
    await expectLater(
      client.getDashboard(token: 't', company: 'VYAPAAR-01'),
      throwsA(
        isA<PilotApiException>()
            .having((e) => e.code, 'code', 'CONFLICT')
            .having((e) => e.statusCode, 'statusCode', 409),
      ),
    );

    final okAdapter = _StubAdapter((_) => _jsonResponse(201, {
          'order': {'id': 'ord-1', 'number': 'SO-1'},
        }));
    final okClient = _makeClient(okAdapter);
    await okClient.submitDealerOrder(
      token: 't',
      company: 'VYAPAAR-01',
      partyCode: '',
      godown: '',
      lines: const [{'sku': 'T12', 'qty': '1', 'unit': 'kg'}],
      shipToAddress: 'Site',
      requestedDate: '2026-12-31',
      freightPayer: 'To-pay',
    );
    expect(okAdapter.lastRequest?.path, '/v1/dealer/orders');
    expect(okAdapter.lastRequest?.data.containsKey('partyCode'), isFalse);
    expect(okAdapter.lastRequest?.data.containsKey('godown'), isFalse);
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
      company: 'VYAPAAR-01',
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
    expect(adapter.lastRequest?.path, '/v1/dealer/orders');
    expect(adapter.lastRequest?.queryParameters, {'company': 'VYAPAAR-01'});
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
        company: 'VYAPAAR-01',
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
