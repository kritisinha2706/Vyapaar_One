import { readFile } from 'node:fs/promises';

function parseDecimalToScaledBigInt(value, scale = 2) {
  const str = String(value ?? '0').trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const paddedFrac = fracPart.padEnd(scale, '0').slice(0, scale);
  const combined = BigInt((intPart || '0') + paddedFrac);
  return negative ? -combined : combined;
}

function formatScaledBigInt(value, scale = 2) {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const factor = 10n ** BigInt(scale);
  const intPart = abs / factor;
  const fracPart = String(abs % factor).padStart(scale, '0');
  return `${negative ? '-' : ''}${intPart}.${fracPart}`;
}

export function createFixtureAdapter({ batchPath, companyCode } = {}) {
  if (!batchPath) {
    throw new TypeError('batchPath is required');
  }

  let cachedBatchPromise;
  function loadBatch() {
    if (!cachedBatchPromise) {
      cachedBatchPromise = readFile(batchPath, 'utf8').then((raw) => JSON.parse(raw));
    }
    return cachedBatchPromise;
  }

  return {
    async identifyCompany() {
      const batch = await loadBatch();
      return {
        externalCompanyKey: batch.company,
        companyCode: companyCode ?? batch.company,
        source: 'fixture',
      };
    },

    async readMasters() {
      const batch = await loadBatch();
      const stock = batch.stock ?? [];
      const bills = batch.bills ?? [];

      const godownSet = new Set();
      const variantMap = new Map();
      const partySet = new Set();

      for (const row of stock) {
        if (row.yard != null) godownSet.add(row.yard);
        if (row.sku != null && !variantMap.has(row.sku)) {
          variantMap.set(row.sku, {
            externalKey: row.sku,
            sku: row.sku,
            label: row.label,
            unit: row.unit,
          });
        }
      }

      for (const bill of bills) {
        if (bill.party != null) partySet.add(bill.party);
      }

      return {
        godowns: [...godownSet].map((code) => ({ externalKey: code, code })),
        variants: [...variantMap.values()],
        parties: [...partySet].map((code) => ({ externalKey: code, code })),
      };
    },

    async readPositions(cutoff) {
      const batch = await loadBatch();
      const effectiveCutoff = cutoff ?? batch.cutoff;
      return (batch.stock ?? []).map((row) => ({
        externalKey: `${row.yard}:${row.sku}`,
        yard: row.yard,
        sku: row.sku,
        label: row.label,
        unit: row.unit,
        quantity: String(row.quantity),
        cutoff: effectiveCutoff,
      }));
    },

    async readBills(cutoff) {
      const batch = await loadBatch();
      const effectiveCutoff = cutoff ?? batch.cutoff;
      return (batch.bills ?? []).map((bill) => ({
        externalKey: `${bill.party}:${bill.key}`,
        party: bill.party,
        key: String(bill.key),
        reference: bill.reference,
        issued: bill.issued,
        due: bill.due ?? null,
        open: String(bill.open),
        cutoff: effectiveCutoff,
      }));
    },

    async readActivity(period) {
      const batch = await loadBatch();
      return {
        period: period ?? batch.date,
        date: batch.date,
        sales: String(batch.sales),
        purchases: String(batch.purchases),
      };
    },

    async readControls(period) {
      const batch = await loadBatch();
      const stock = batch.stock ?? [];
      const bills = batch.bills ?? [];

      let stockQtyScaled = 0n;
      for (const row of stock) {
        stockQtyScaled += parseDecimalToScaledBigInt(row.quantity, 6);
      }

      let billsOpenScaled = 0n;
      for (const bill of bills) {
        billsOpenScaled += parseDecimalToScaledBigInt(bill.open, 2);
      }

      return {
        company: batch.company,
        batch: batch.batch,
        cutoff: batch.cutoff,
        period: period ?? batch.date,
        counts: {
          stock: stock.length,
          bills: bills.length,
        },
        totals: {
          stockQuantity: formatScaledBigInt(stockQtyScaled, 6),
          billsOpen: formatScaledBigInt(billsOpenScaled, 2),
          sales: String(batch.sales),
          purchases: String(batch.purchases),
        },
      };
    },
  };
}
