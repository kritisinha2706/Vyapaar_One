/// Typed models aligned with contracts/pilot.openapi.json.
class SnapshotMeta {
  const SnapshotMeta({
    required this.company,
    required this.batch,
    required this.cutoff,
    required this.date,
    required this.stale,
    required this.fixture,
  });

  final String company;
  final String batch;
  final String cutoff;
  final String date;
  final bool stale;
  final bool fixture;

  factory SnapshotMeta.fromJson(Map<String, dynamic> json) {
    return SnapshotMeta(
      company: json['company'] as String,
      batch: json['batch'] as String,
      cutoff: json['cutoff'] as String,
      date: json['date'] as String,
      stale: json['stale'] as bool,
      fixture: json['fixture'] as bool,
    );
  }
}

class SyncStatus {
  const SyncStatus({
    required this.meta,
    required this.lastAttempt,
  });

  final SnapshotMeta meta;
  final String lastAttempt;

  factory SyncStatus.fromJson(Map<String, dynamic> json) {
    return SyncStatus(
      meta: SnapshotMeta.fromJson(json['meta'] as Map<String, dynamic>),
      lastAttempt: json['lastAttempt'] as String,
    );
  }
}

class DashboardSummary {
  const DashboardSummary({
    required this.meta,
    required this.sales,
    required this.purchases,
    required this.outstanding,
    required this.overdue,
    required this.unknownDue,
  });

  final SnapshotMeta meta;
  final String sales;
  final String purchases;
  final String outstanding;
  final String overdue;
  final String unknownDue;

  factory DashboardSummary.fromJson(Map<String, dynamic> json) {
    return DashboardSummary(
      meta: SnapshotMeta.fromJson(json['meta'] as Map<String, dynamic>),
      sales: json['sales'] as String,
      purchases: json['purchases'] as String,
      outstanding: json['outstanding'] as String,
      overdue: json['overdue'] as String,
      unknownDue: json['unknownDue'] as String,
    );
  }
}

class StockPosition {
  const StockPosition({
    required this.yard,
    required this.sku,
    required this.label,
    required this.unit,
    required this.quantity,
  });

  final String yard;
  final String sku;
  final String label;
  final String unit;
  final String quantity;

  factory StockPosition.fromJson(Map<String, dynamic> json) {
    return StockPosition(
      yard: json['yard'] as String,
      sku: json['sku'] as String,
      label: json['label'] as String,
      unit: json['unit'] as String,
      quantity: json['quantity'] as String,
    );
  }
}

class StockResponse {
  const StockResponse({
    required this.meta,
    required this.items,
  });

  final SnapshotMeta meta;
  final List<StockPosition> items;

  factory StockResponse.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>;
    return StockResponse(
      meta: SnapshotMeta.fromJson(json['meta'] as Map<String, dynamic>),
      items: rawItems
          .map((item) => StockPosition.fromJson(item as Map<String, dynamic>))
          .toList(),
    );
  }
}

class Bill {
  const Bill({
    required this.party,
    required this.key,
    required this.reference,
    required this.issued,
    required this.due,
    required this.open,
  });

  final String party;
  final String key;
  final String reference;
  final String issued;
  final String? due;
  final String open;

  factory Bill.fromJson(Map<String, dynamic> json) {
    return Bill(
      party: json['party'] as String,
      key: json['key'] as String,
      reference: json['reference'] as String,
      issued: json['issued'] as String,
      due: json['due'] as String?,
      open: json['open'] as String,
    );
  }
}

class BillsResponse {
  const BillsResponse({
    required this.meta,
    required this.items,
  });

  final SnapshotMeta meta;
  final List<Bill> items;

  factory BillsResponse.fromJson(Map<String, dynamic> json) {
    final rawItems = json['items'] as List<dynamic>;
    return BillsResponse(
      meta: SnapshotMeta.fromJson(json['meta'] as Map<String, dynamic>),
      items: rawItems
          .map((item) => Bill.fromJson(item as Map<String, dynamic>))
          .toList(),
    );
  }
}

class PilotApiException implements Exception {
  const PilotApiException({
    required this.code,
    required this.message,
    this.statusCode,
    this.requestId,
  });

  final String code;
  final String message;
  final int? statusCode;
  final String? requestId;

  bool get isNoSnapshot => code == 'NO_SNAPSHOT';
  bool get isForbidden => code == 'FORBIDDEN' || statusCode == 403;
  bool get isUnauthenticated =>
      code == 'UNAUTHENTICATED' || statusCode == 401;
  bool get isNetworkError => code == 'NETWORK_ERROR';

  @override
  String toString() => 'PilotApiException($code, $statusCode): $message';
}
