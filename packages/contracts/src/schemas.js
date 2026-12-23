const STOCK_QTY_RE = /^-?[0-9]+(\.[0-9]{1,6})?$/;
const MONEY_RE = /^[0-9]+\.[0-9]{2}$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/;

function isValidCalendarDate(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidIsoDate(value) {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  return isValidCalendarDate(Number(match[1]), Number(match[2]), Number(match[3]));
}

function isValidIsoDateTime(value) {
  const match = ISO_DATETIME_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6]);
  if (!isValidCalendarDate(year, month, day)) return false;
  if (hour > 23 || minute > 59 || second > 59) return false;
  if (match[7] !== undefined) {
    const offHour = Number(match[8]);
    const offMinute = Number(match[9]);
    if (offHour > 23 || offMinute > 59) return false;
  }
  return true;
}

const nonEmptyString = { type: 'string', minLength: 1 };
const moneyString = { type: 'string', pattern: MONEY_RE };
const stockQtyString = { type: 'string', pattern: STOCK_QTY_RE };
const isoDate = { type: 'string', format: 'date' };
const nullableIsoDate = { type: 'string', format: 'date', nullable: true };
const isoDateTime = { type: 'string', format: 'date-time' };

const SCHEMAS = {
  Stock: {
    type: 'object',
    properties: {
      yard: nonEmptyString,
      sku: nonEmptyString,
      label: nonEmptyString,
      unit: nonEmptyString,
      quantity: stockQtyString,
    },
    required: ['yard', 'sku', 'label', 'unit', 'quantity'],
    additionalProperties: false,
  },
  Bill: {
    type: 'object',
    properties: {
      party: nonEmptyString,
      key: nonEmptyString,
      reference: nonEmptyString,
      issued: isoDate,
      due: nullableIsoDate,
      open: moneyString,
    },
    required: ['party', 'key', 'reference', 'issued', 'due', 'open'],
    additionalProperties: false,
  },
  Batch: {
    type: 'object',
    properties: {
      company: nonEmptyString,
      batch: nonEmptyString,
      cutoff: isoDateTime,
      date: isoDate,
      sales: moneyString,
      purchases: moneyString,
      stock: { type: 'array', items: { $ref: 'Stock' } },
      bills: { type: 'array', items: { $ref: 'Bill' } },
    },
    required: ['company', 'batch', 'cutoff', 'date', 'sales', 'purchases', 'stock', 'bills'],
    additionalProperties: false,
  },
  Meta: {
    type: 'object',
    properties: {
      company: nonEmptyString,
      batch: nonEmptyString,
      cutoff: isoDateTime,
      date: isoDate,
      stale: { type: 'boolean' },
      fixture: { type: 'boolean' },
    },
    required: ['company', 'batch', 'cutoff', 'date', 'stale', 'fixture'],
    additionalProperties: false,
  },
  Status: {
    type: 'object',
    properties: {
      meta: { $ref: 'Meta' },
      lastAttempt: { type: 'string', enum: ['published', 'rejected', 'pending'] },
    },
    required: ['meta', 'lastAttempt'],
    additionalProperties: false,
  },
  Summary: {
    type: 'object',
    properties: {
      meta: { $ref: 'Meta' },
      sales: moneyString,
      purchases: moneyString,
      outstanding: moneyString,
      overdue: moneyString,
      unknownDue: moneyString,
    },
    required: ['meta', 'sales', 'purchases', 'outstanding', 'overdue', 'unknownDue'],
    additionalProperties: false,
  },
  Positions: {
    type: 'object',
    properties: {
      meta: { $ref: 'Meta' },
      items: { type: 'array', items: { $ref: 'Stock' } },
    },
    required: ['meta', 'items'],
    additionalProperties: false,
  },
  Bills: {
    type: 'object',
    properties: {
      meta: { $ref: 'Meta' },
      items: { type: 'array', items: { $ref: 'Bill' } },
    },
    required: ['meta', 'items'],
    additionalProperties: false,
  },
  Published: {
    type: 'object',
    properties: {
      batch: nonEmptyString,
      status: { type: 'string', enum: ['published'] },
    },
    required: ['batch', 'status'],
    additionalProperties: false,
  },
  Failure: {
    type: 'object',
    properties: {
      code: nonEmptyString,
      message: nonEmptyString,
      requestId: nonEmptyString,
    },
    required: ['code', 'message', 'requestId'],
    additionalProperties: false,
  },
};

function checkSchema(value, schema, path, errors) {
  if (schema.$ref) {
    checkSchema(value, SCHEMAS[schema.$ref], path, errors);
    return;
  }

  if (value === null) {
    if (!schema.nullable) {
      errors.push(`${path} must not be null`);
    }
    return;
  }

  if (schema.type === 'object') {
    if (typeof value !== 'object' || Array.isArray(value)) {
      errors.push(`${path} must be an object`);
      return;
    }

    for (const key of schema.required) {
      if (!Object.hasOwn(value, key)) {
        errors.push(`${path}.${key} is required`);
      }
    }

    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(schema.properties, key)) {
        if (schema.additionalProperties === false) {
          errors.push(`${path}.${key} is not allowed`);
        }
        continue;
      }
      checkSchema(value[key], schema.properties[key], `${path}.${key}`, errors);
    }
    return;
  }

  if (schema.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${path} must be an array`);
      return;
    }
    for (let i = 0; i < value.length; i += 1) {
      checkSchema(value[i], schema.items, `${path}[${i}]`, errors);
    }
    return;
  }

  if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') {
      errors.push(`${path} must be a boolean`);
    }
    return;
  }

  if (schema.type === 'string') {
    if (typeof value !== 'string') {
      errors.push(`${path} must be a string`);
      return;
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path} must be a non-empty string`);
    }
    if (schema.enum !== undefined && !schema.enum.includes(value)) {
      errors.push(`${path} must be one of ${schema.enum.join(', ')}`);
    }
    if (schema.pattern !== undefined && !schema.pattern.test(value)) {
      errors.push(`${path} does not match required format`);
    }
    if (schema.format === 'date' && !isValidIsoDate(value)) {
      errors.push(`${path} must be a valid YYYY-MM-DD date`);
    }
    if (schema.format === 'date-time' && !isValidIsoDateTime(value)) {
      errors.push(`${path} must be a valid ISO date-time`);
    }
  }
}

export function validateSchema(value, schemaName) {
  const schema = SCHEMAS[schemaName];
  if (!schema) {
    return { ok: false, errors: [`Unknown schema: ${schemaName}`] };
  }
  const errors = [];
  checkSchema(value, schema, schemaName, errors);
  return errors.length === 0 ? { ok: true, value } : { ok: false, errors };
}

export function validateBatchBusinessRules(batch, { queryCompany, nowIso }) {
  if (typeof queryCompany !== 'string' || queryCompany.length === 0) {
    return { ok: false, code: 'INVALID_QUERY', message: 'company query parameter is required' };
  }
  if (typeof nowIso !== 'string' || !isValidIsoDateTime(nowIso)) {
    return { ok: false, code: 'INVALID_QUERY', message: 'nowIso must be a valid ISO date-time' };
  }
  if (batch.company !== queryCompany) {
    return { ok: false, code: 'INVALID_BATCH', message: 'Batch company must match query company' };
  }

  const stockKeys = new Set();
  for (const row of batch.stock) {
    const key = `${row.yard}\0${row.sku}`;
    if (stockKeys.has(key)) {
      return {
        ok: false,
        code: 'INVALID_BATCH',
        message: `Duplicate stock key for yard ${row.yard} and sku ${row.sku}`,
      };
    }
    stockKeys.add(key);
  }

  const billKeys = new Set();
  for (const bill of batch.bills) {
    const key = `${bill.party}\0${bill.key}`;
    if (billKeys.has(key)) {
      return {
        ok: false,
        code: 'INVALID_BATCH',
        message: `Duplicate bill key for party ${bill.party} and key ${bill.key}`,
      };
    }
    billKeys.add(key);
  }

  if (Date.parse(batch.cutoff) > Date.parse(nowIso)) {
    return { ok: false, code: 'INVALID_BATCH', message: 'Batch cutoff cannot be in the future' };
  }

  return { ok: true };
}
