const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/**
 * Format an ISO timestamp in Asia/Kolkata as "23 Dec 2026, 10:30 IST".
 */
export function formatIST(isoString) {
  if (!isoString) return '—';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '—';
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const day = String(ist.getUTCDate()).padStart(2, '0');
  const month = MONTH_SHORT[ist.getUTCMonth()];
  const year = ist.getUTCFullYear();
  const hours = String(ist.getUTCHours()).padStart(2, '0');
  const minutes = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hours}:${minutes} IST`;
}

/**
 * Format an exact decimal string (e.g. "120000.00") as Indian Rupee "₹1,20,000.00"
 * without floating-point rounding.
 */
export function formatINR(decimalStr) {
  if (decimalStr == null || decimalStr === '') return '—';
  const raw = String(decimalStr).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) return raw;
  const [, sign, intPart, fracPart = '00'] = match;
  const decimals = fracPart.length >= 2 ? fracPart : fracPart.padEnd(2, '0');
  let grouped = intPart;
  if (intPart.length > 3) {
    const tail = intPart.slice(-3);
    const head = intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${head},${tail}`;
  }
  return `${sign}₹${grouped}.${decimals}`;
}

/**
 * Integer days from fromDateStr to toDateStr (YYYY-MM-DD, UTC midnight).
 */
export function daysBetween(fromDateStr, toDateStr) {
  if (!fromDateStr || !toDateStr) return null;
  const parse = (s) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const a = parse(fromDateStr);
  const b = parse(toDateStr);
  if (a === null || b === null) return null;
  return Math.round((b - a) / (24 * 60 * 60 * 1000));
}

/**
 * Classify a bill due date relative to the snapshot business date (T09).
 * 0 days or future => current ("Due today" vs "Due later", chip "Due later/today")
 * 1..30 => "1-30"
 * 31..60 => "31-60"
 * 61+ => "61+"
 * null/missing => "unknown"
 */
export function classifyAgingBucket(dueDate, businessDate) {
  if (!dueDate) {
    return {
      bucket: 'unknown',
      chip: 'Unknown',
      label: 'Unknown',
      tone: 'warning',
      daysPastDue: null,
    };
  }
  const pastDue = daysBetween(dueDate, businessDate);
  if (pastDue === null) {
    return {
      bucket: 'unknown',
      chip: 'Unknown',
      label: 'Unknown',
      tone: 'warning',
      daysPastDue: null,
    };
  }
  if (pastDue < 0) {
    return {
      bucket: 'current',
      chip: 'Due later/today',
      label: 'Due later',
      tone: 'success',
      daysPastDue: pastDue,
    };
  }
  if (pastDue === 0) {
    return {
      bucket: 'current',
      chip: 'Due later/today',
      label: 'Due today',
      tone: 'primary',
      daysPastDue: 0,
    };
  }
  if (pastDue <= 30) {
    return {
      bucket: '1-30',
      chip: '1–30',
      label: 'Overdue · 1–30d',
      tone: 'warning',
      daysPastDue: pastDue,
    };
  }
  if (pastDue <= 60) {
    return {
      bucket: '31-60',
      chip: '31–60',
      label: 'Overdue · 31–60d',
      tone: 'error',
      daysPastDue: pastDue,
    };
  }
  return {
    bucket: '61+',
    chip: '61+',
    label: 'Overdue · 61+d',
    tone: 'error',
    daysPastDue: pastDue,
  };
}

export const AGING_CHIPS = [
  { id: 'all', label: 'All' },
  { id: 'current', label: 'Due later/today' },
  { id: '1-30', label: '1–30' },
  { id: '31-60', label: '31–60' },
  { id: '61+', label: '61+' },
  { id: 'unknown', label: 'Unknown' },
];

export function sortStock(items = []) {
  return [...items].sort((a, b) => {
    const yardCmp = String(a.yard ?? '').localeCompare(String(b.yard ?? ''));
    if (yardCmp !== 0) return yardCmp;
    return String(a.sku ?? '').localeCompare(String(b.sku ?? ''));
  });
}

/**
 * Oldest due date first, nulls last, then stable bill key.
 */
export function sortBills(items = []) {
  return [...items].sort((a, b) => {
    const aNull = a.due == null || a.due === '';
    const bNull = b.due == null || b.due === '';
    if (aNull !== bNull) return aNull ? 1 : -1;
    if (!aNull && !bNull) {
      const dueCmp = String(a.due).localeCompare(String(b.due));
      if (dueCmp !== 0) return dueCmp;
    }
    return String(a.key ?? '').localeCompare(String(b.key ?? ''), undefined, {
      numeric: true,
    });
  });
}

const FAILURE_COPY = {
  INVALID_BATCH: {
    title: 'Invalid batch payload',
    explanation: 'One or more required fields or numeric formats failed validation.',
    nextAction: 'Fix the source batch format and retry read/import.',
  },
  UNKNOWN_MAPPING: {
    title: 'Unmapped external key',
    explanation: 'An SKU, yard, or party key in this batch has no approved local mapping.',
    nextAction: 'Review external and local candidates before retrying import.',
  },
  KEY_REUSED: {
    title: 'Batch key reused with different content',
    explanation: 'This batch ID was already published with a different content digest.',
    nextAction: 'Assign a new batch ID for corrected data. Original snapshot is untouched.',
  },
  VERSION_CONFLICT: {
    title: 'Older cutoff rejected',
    explanation: 'A newer snapshot is already published, so this older batch cannot replace it.',
    nextAction: 'Verify the source cutoff date before sending a newer export.',
  },
  STALE_CUTOFF: {
    title: 'Older cutoff rejected',
    explanation: 'A newer snapshot is already published, so this older batch cannot replace it.',
    nextAction: 'Verify the source cutoff date before sending a newer export.',
  },
  FUTURE_CUTOFF: {
    title: 'Future cutoff rejected',
    explanation: 'The batch cutoff timestamp is ahead of the server business clock.',
    nextAction: 'Check the source system clock and re-export.',
  },
  NO_SNAPSHOT: {
    title: 'Waiting for first import',
    explanation: 'No valid snapshot has been published for this company yet.',
    nextAction: 'Run the local importer or verify company selection.',
  },
};

export function formatFailureReason(code) {
  if (!code) {
    return {
      title: 'Import rejected',
      explanation: 'The batch was not published. Check attempt issues for details.',
      nextAction: 'Review the source batch and retry import.',
    };
  }
  return (
    FAILURE_COPY[code] ?? {
      title: `Import issue (${code})`,
      explanation: 'The batch did not pass publication checks.',
      nextAction: 'Review the recorded issues before retrying import.',
    }
  );
}

const VALID_ROUTES = new Set([
  'overview',
  'stock',
  'parties',
  'inventory',
  'orders',
  'dispatch',
  'purchases',
  'accounting',
  'reports',
  'sync',
  'settings',
]);

export function parseHashRoute(hash) {
  const cleaned = String(hash ?? '').replace(/^#\/?/, '');
  const [rawPath, rawQuery = ''] = cleaned.split('?');
  const route = VALID_ROUTES.has(rawPath) ? rawPath : 'overview';
  const params = Object.fromEntries(new URLSearchParams(rawQuery).entries());
  return { route, params };
}

export function buildHashRoute(route, params = {}) {
  const safeRoute = VALID_ROUTES.has(route) ? route : 'overview';
  const search = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && String(v).trim() !== '') {
      search.set(k, String(v).trim());
    }
  }
  const qs = search.toString();
  return qs ? `#/${safeRoute}?${qs}` : `#/${safeRoute}`;
}
