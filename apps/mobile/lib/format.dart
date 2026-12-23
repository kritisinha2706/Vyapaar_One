import 'models.dart';

const List<String> _months = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/// Formats an exact decimal string as Indian rupees without converting to double.
String formatInr(String raw) {
  final trimmed = raw.trim();
  if (trimmed.isEmpty) return '₹0.00';

  final negative = trimmed.startsWith('-');
  final unsigned = negative || trimmed.startsWith('+')
      ? trimmed.substring(1)
      : trimmed;

  final dotIndex = unsigned.indexOf('.');
  final intPart = dotIndex == -1 ? unsigned : unsigned.substring(0, dotIndex);
  var fracPart = dotIndex == -1 ? '00' : unsigned.substring(dotIndex + 1);
  if (fracPart.length == 1) fracPart = '${fracPart}0';

  final digits = intPart.replaceFirst(RegExp(r'^0+(?=\d)'), '');
  final grouped = _groupIndian(digits.isEmpty ? '0' : digits);
  final sign = negative ? '-' : '';
  return '$sign₹$grouped.$fracPart';
}

String _groupIndian(String digits) {
  if (digits.length <= 3) return digits;
  final tail = digits.substring(digits.length - 3);
  var rest = digits.substring(0, digits.length - 3);
  final chunks = <String>[];
  while (rest.length > 2) {
    chunks.add(rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) chunks.add(rest);
  return '${chunks.reversed.join(',')},$tail';
}

/// Formats an ISO-8601 UTC timestamp in IST (+05:30), e.g. "23 Dec 2026, 10:30 IST".
String formatIst(String isoTimestamp) {
  final parsed = DateTime.tryParse(isoTimestamp);
  if (parsed == null) return isoTimestamp;
  final ist = parsed.toUtc().add(const Duration(hours: 5, minutes: 30));
  final day = ist.day.toString().padLeft(2, '0');
  final month = _months[ist.month - 1];
  final hour = ist.hour.toString().padLeft(2, '0');
  final minute = ist.minute.toString().padLeft(2, '0');
  return '$day $month ${ist.year}, $hour:$minute IST';
}

/// Formats an ISO date (YYYY-MM-DD) as "23 Dec 2026".
String formatDate(String isoDate) {
  final parts = isoDate.split('-');
  if (parts.length != 3) return isoDate;
  final year = int.tryParse(parts[0]);
  final month = int.tryParse(parts[1]);
  final day = int.tryParse(parts[2]);
  if (year == null || month == null || day == null || month < 1 || month > 12) {
    return isoDate;
  }
  return '${day.toString().padLeft(2, '0')} ${_months[month - 1]} $year';
}

int? _daysBetween(String fromDate, String toDate) {
  final from = DateTime.tryParse('${fromDate}T00:00:00Z');
  final to = DateTime.tryParse('${toDate}T00:00:00Z');
  if (from == null || to == null) return null;
  return to.difference(from).inDays;
}

enum AgingFilter {
  all('All'),
  dueLaterOrToday('Due later/today'),
  days1To30('1–30'),
  days31To60('31–60'),
  days61Plus('61+'),
  unknown('Unknown');

  const AgingFilter(this.label);
  final String label;
}

/// Days past due relative to the snapshot business date. Returns null if due date is missing.
int? daysOverdue(Bill bill, String snapshotDate) {
  final due = bill.due;
  if (due == null || due.isEmpty) return null;
  return _daysBetween(due, snapshotDate);
}

bool isDueToday(Bill bill, String snapshotDate) {
  final overdue = daysOverdue(bill, snapshotDate);
  return overdue == 0;
}

AgingFilter billAgingBucket(Bill bill, String snapshotDate) {
  final overdue = daysOverdue(bill, snapshotDate);
  if (overdue == null) return AgingFilter.unknown;
  if (overdue <= 0) return AgingFilter.dueLaterOrToday;
  if (overdue <= 30) return AgingFilter.days1To30;
  if (overdue <= 60) return AgingFilter.days31To60;
  return AgingFilter.days61Plus;
}
