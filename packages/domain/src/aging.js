import { formatDecimal, parseDecimal } from './decimal.js';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

function parseUtcDateMs(isoDate) {
  if (typeof isoDate !== 'string') {
    throw new TypeError('Date must be an ISO YYYY-MM-DD string');
  }
  const match = ISO_DATE_RE.exec(isoDate);
  if (!match) {
    throw new RangeError(`Invalid ISO date: ${JSON.stringify(isoDate)}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);

  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${JSON.stringify(isoDate)}`);
  }
  return ms;
}

export function daysPastDue(dueDate, businessDate) {
  parseUtcDateMs(businessDate);
  if (dueDate === null) {
    return null;
  }
  return (parseUtcDateMs(businessDate) - parseUtcDateMs(dueDate)) / MS_PER_DAY;
}

export function classifyAgingBucket(dueDate, businessDate) {
  const days = daysPastDue(dueDate, businessDate);
  if (days === null) {
    return 'unknown';
  }
  if (days <= 0) {
    return 'current';
  }
  if (days <= 30) {
    return '1-30';
  }
  if (days <= 60) {
    return '31-60';
  }
  return '61+';
}

export function summarizeBills(bills, businessDate) {
  parseUtcDateMs(businessDate);
  let outstanding = 0n;
  let overdue = 0n;
  let unknownDue = 0n;

  for (const bill of bills) {
    const open = parseDecimal(bill.open, 2);
    outstanding += open;

    if (bill.due === null) {
      unknownDue += open;
    } else {
      parseUtcDateMs(bill.due);
      if (bill.due < businessDate) {
        overdue += open;
      }
    }
  }

  return {
    outstanding: formatDecimal(outstanding, 2),
    overdue: formatDecimal(overdue, 2),
    unknownDue: formatDecimal(unknownDue, 2),
  };
}
