import { parseDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
import {
  MONEY_SCALE,
  QTY_SCALE,
  computeLineAmountBig,
  fmtMoney,
  fmtQty,
  parseMoney,
  parseQty,
  payloadDigest as canonicalDigest,
  requireExpectedVersion,
  requireText,
} from './validation.js';

function runIdempotent(opsRepo, { companyId, actorRef, operation, idempotencyKey, payload }, fn) {
  return opsRepo.withCompanyLock(companyId, async () => {
    if (idempotencyKey) {
      const digest = canonicalDigest(payload);
      const existing = await opsRepo.getIdempotency(companyId, actorRef, operation, idempotencyKey);
      if (existing) {
        if (existing.digest !== digest) {
          throw new AppError(409, 'KEY_REUSED', 'Idempotency-Key already used with a different payload.');
        }
        return { ...existing.body, replayed: true };
      }
      const result = await fn();
      await opsRepo.saveIdempotency(companyId, actorRef, operation, idempotencyKey, {
        digest,
        status: 200,
        body: result,
      });
      return result;
    }
    return fn();
  });
}

async function computePartyExposureBig(opsRepo, companyId, partyCode) {
  const orders = await opsRepo.listOrders({ companyId, partyCode });
  let total = 0n;
  for (const o of orders) {
    if (o.status === 'APPROVED' || o.status === 'PARTIALLY_CANCELLED') {
      total += parseDecimal(o.exposureAmount ?? '0.00', MONEY_SCALE);
    }
  }
  return total;
}

export function createOrdersService({ opsRepo, clock = () => new Date() }) {
  const nowIso = () => clock().toISOString();

  return {
    async listOrders({ companyId, partyCode, status }) {
      return { items: await opsRepo.listOrders({ companyId, partyCode, status }) };
    },

    async getOrder({ companyId, orderId }) {
      const order = await opsRepo.getOrder(companyId, orderId);
      if (!order) {
        throw new AppError(404, 'NOT_FOUND', 'Order not found.');
      }
      return { order };
    },

    async setPrice({ companyId, sku, rate, unit = 'unit', actorRef }) {
      const s = requireText(sku, 'sku');
      const u = requireText(unit, 'unit');
      const r = parseMoney(rate, 'rate');
      return opsRepo.withCompanyLock(companyId, async () => {
        const current = await opsRepo.getPrice(companyId, s);
        const version = current ? current.version + 1 : 1;
        const price = await opsRepo.setPrice({
          companyId,
          sku: s,
          rate: fmtMoney(r),
          unit: u,
          version,
          updatedBy: actorRef,
          updatedAt: nowIso(),
        });
        return { price };
      });
    },

    async setDealerTerms({ companyId, partyCode, creditLimit, actorRef }) {
      const party = requireText(partyCode, 'partyCode');
      const limit = parseMoney(creditLimit, 'creditLimit', { allowZero: true });
      return opsRepo.withCompanyLock(companyId, async () => {
        const terms = await opsRepo.setDealerTerms({
          companyId,
          partyCode: party,
          creditLimit: fmtMoney(limit),
          updatedBy: actorRef,
          updatedAt: nowIso(),
        });
        return { dealerTerms: terms };
      });
    },

    async createOrder({
      companyId,
      partyCode,
      godown,
      lines,
      shipToAddress = null,
      requestedDate = null,
      freightPayer = null,
      actorRef,
      idempotencyKey,
    }) {
      const party = requireText(partyCode, 'partyCode');
      const g = requireText(godown, 'godown');
      if (!Array.isArray(lines) || lines.length === 0) {
        throw new AppError(400, 'INVALID_INPUT', 'Order must include at least one line.');
      }
      const optionalText = (val, field) => {
        if (val === undefined || val === null) return null;
        if (typeof val !== 'string') {
          throw new AppError(400, 'INVALID_INPUT', `${field} must be a string.`);
        }
        const trimmed = val.trim();
        return trimmed.length > 0 ? trimmed : null;
      };
      const shipTo = optionalText(shipToAddress, 'shipToAddress');
      const reqDate = optionalText(requestedDate, 'requestedDate');
      const freight = optionalText(freightPayer, 'freightPayer');

      const payload = {
        partyCode: party,
        godown: g,
        lines,
        shipToAddress: shipTo,
        requestedDate: reqDate,
        freightPayer: freight,
      };
      return runIdempotent(
        opsRepo,
        { companyId, actorRef, operation: 'order.create', idempotencyKey, payload },
        async () => {
          const builtLines = [];
          let totalBig = 0n;
          const quoteVersions = {};

          for (const raw of lines) {
            const sku = requireText(raw?.sku, 'line.sku');
            const qtyBig = parseQty(raw?.qty, 'line.qty');
            const price = await opsRepo.getPrice(companyId, sku);
            if (!price) {
              throw new AppError(404, 'PRICE_NOT_FOUND', `No active price found for SKU '${sku}'.`);
            }
            const rateBig = parseDecimal(price.rate, MONEY_SCALE);
            const amountBig = computeLineAmountBig(qtyBig, rateBig);
            totalBig += amountBig;
            quoteVersions[sku] = price.version;

            builtLines.push({
              sku,
              qty: fmtQty(qtyBig),
              unit: price.unit,
              rateSnapshot: price.rate,
              priceVersion: price.version,
              amount: fmtMoney(amountBig),
              reservedQty: '0',
              shippedQty: '0',
              cancelledQty: '0',
            });
          }

          const now = nowIso();
          const order = await opsRepo.saveOrder({
            id: opsRepo.nextId('ord'),
            companyId,
            partyCode: party,
            godown: g,
            shipToAddress: shipTo,
            requestedDate: reqDate,
            freightPayer: freight,
            status: 'DRAFT',
            version: 1,
            revision: 1,
            quoteVersion: quoteVersions,
            lines: builtLines,
            totalAmount: fmtMoney(totalBig),
            reservedAmount: '0.00',
            exposureAmount: '0.00',
            reservations: [],
            decisions: [
              {
                action: 'CREATE',
                actorRef,
                at: now,
              },
            ],
            createdBy: actorRef,
            createdAt: now,
            updatedAt: now,
          });

          return { order };
        }
      );
    },

    async submitOrder({ companyId, orderId, expectedVersion, actorRef, idempotencyKey }) {
      const expVer = requireExpectedVersion(expectedVersion);
      const payload = { orderId, expectedVersion: expVer };

      return runIdempotent(
        opsRepo,
        { companyId, actorRef, operation: 'order.submit', idempotencyKey, payload },
        async () => {
          const order = await opsRepo.getOrder(companyId, orderId);
          if (!order) {
            throw new AppError(404, 'NOT_FOUND', 'Order not found.');
          }
          if (order.version !== expVer) {
            throw new AppError(409, 'VERSION_CONFLICT', 'Order version has changed.');
          }
          if (order.status !== 'DRAFT') {
            throw new AppError(409, 'INVALID_ORDER_STATE', `Cannot submit order in status '${order.status}'.`);
          }

          // T18: Reject stale quote before any commitment.
          for (const line of order.lines) {
            const current = await opsRepo.getPrice(companyId, line.sku);
            if (!current || current.version !== line.priceVersion) {
              throw new AppError(
                409,
                'STALE_QUOTE',
                `Price for SKU '${line.sku}' changed since draft creation.`
              );
            }
          }

          const now = nowIso();
          const updated = await opsRepo.saveOrder({
            ...order,
            status: 'SUBMITTED',
            version: order.version + 1,
            decisions: [
              ...order.decisions,
              { action: 'SUBMIT', actorRef, at: now },
            ],
            updatedAt: now,
          });

          return { order: updated };
        }
      );
    },

    async approveOrder({
      companyId,
      orderId,
      expectedVersion,
      exceptionDecision = null,
      actorRef,
      role,
      idempotencyKey,
    }) {
      const expVer = requireExpectedVersion(expectedVersion);
      const payload = { orderId, expectedVersion: expVer, exceptionDecision };

      return runIdempotent(
        opsRepo,
        { companyId, actorRef, operation: 'order.approve', idempotencyKey, payload },
        async () => {
          const order = await opsRepo.getOrder(companyId, orderId);
          if (!order) {
            throw new AppError(404, 'NOT_FOUND', 'Order not found.');
          }
          if (order.version !== expVer) {
            throw new AppError(409, 'VERSION_CONFLICT', 'Order version has changed.');
          }
          if (order.status !== 'SUBMITTED') {
            throw new AppError(409, 'INVALID_ORDER_STATE', `Cannot approve order in status '${order.status}'.`);
          }

          // Aggregate requested qty per SKU for T16 stock validation.
          const demandBySku = new Map();
          for (const line of order.lines) {
            const qtyBig = parseDecimal(line.qty, QTY_SCALE);
            demandBySku.set(line.sku, (demandBySku.get(line.sku) ?? 0n) + qtyBig);
          }

          for (const [sku, needed] of demandBySku.entries()) {
            const bal = await opsRepo.getBalance(companyId, order.godown, sku);
            const available = parseDecimal(bal.sellable, QTY_SCALE) - parseDecimal(bal.reserved, QTY_SCALE);
            if (available < needed) {
              throw new AppError(
                409,
                'INSUFFICIENT_STOCK',
                `Insufficient available stock for SKU '${sku}' in godown '${order.godown}'.`
              );
            }
          }

          // T17: Credit exposure check with OWNER-only explicit override.
          const terms = await opsRepo.getDealerTerms(companyId, order.partyCode);
          const limitBig = parseDecimal(terms.creditLimit, MONEY_SCALE);
          const currentExposure = await computePartyExposureBig(opsRepo, companyId, order.partyCode);
          const orderTotal = parseDecimal(order.totalAmount, MONEY_SCALE);
          const projected = currentExposure + orderTotal;
          let usedException = false;

          if (projected > limitBig) {
            const reason =
              typeof exceptionDecision?.reason === 'string'
                ? exceptionDecision.reason.trim()
                : '';
            if (!reason) {
              throw new AppError(
                409,
                'CREDIT_LIMIT_EXCEEDED',
                `Projected exposure ${fmtMoney(projected)} exceeds credit limit ${fmtMoney(limitBig)}.`
              );
            }
            if (role !== 'OWNER') {
              throw new AppError(
                403,
                'FORBIDDEN',
                'Only OWNER may approve a credit-limit exception.'
              );
            }
            usedException = true;
          }

          const now = nowIso();
          const eventKey = opsRepo.nextId('res');
          const reservations = [];
          const nextLines = [];
          let leg = 0;

          for (const line of order.lines) {
            leg += 1;
            const qtyBig = parseDecimal(line.qty, QTY_SCALE);
            const bal = await opsRepo.getBalance(companyId, order.godown, line.sku);
            const nextReserved = parseDecimal(bal.reserved, QTY_SCALE) + qtyBig;

            await opsRepo.setBalance({
              ...bal,
              reserved: fmtQty(nextReserved),
            });

            await opsRepo.appendMovement({
              companyId,
              godown: order.godown,
              sku: line.sku,
              eventKey,
              legNumber: leg,
              kind: 'RESERVATION',
              actorRef,
              occurredAt: now,
              sellableDelta: '0',
              reservedDelta: fmtQty(qtyBig),
              damagedDelta: '0',
              inTransitDelta: '0',
              poPendingDelta: '0',
              note: order.id,
            });

            reservations.push({
              godown: order.godown,
              sku: line.sku,
              qty: fmtQty(qtyBig),
              eventKey,
            });

            nextLines.push({
              ...line,
              reservedQty: fmtQty(qtyBig),
            });
          }

          const updated = await opsRepo.saveOrder({
            ...order,
            status: 'APPROVED',
            version: order.version + 1,
            lines: nextLines,
            reservedAmount: order.totalAmount,
            exposureAmount: order.totalAmount,
            reservations,
            decisions: [
              ...order.decisions,
              {
                action: 'APPROVE',
                actorRef,
                role,
                exception: usedException,
                reason: usedException ? exceptionDecision.reason.trim() : null,
                projectedExposure: fmtMoney(projected),
                creditLimit: fmtMoney(limitBig),
                at: now,
              },
            ],
            updatedAt: now,
          });

          return { order: updated };
        }
      );
    },

    async cancelRemainder({ companyId, orderId, expectedVersion, reason = null, actorRef, idempotencyKey }) {
      const expVer = requireExpectedVersion(expectedVersion);
      const payload = { orderId, expectedVersion: expVer, reason };

      return runIdempotent(
        opsRepo,
        { companyId, actorRef, operation: 'order.cancel_remainder', idempotencyKey, payload },
        async () => {
          const order = await opsRepo.getOrder(companyId, orderId);
          if (!order) {
            throw new AppError(404, 'NOT_FOUND', 'Order not found.');
          }
          if (order.version !== expVer) {
            throw new AppError(409, 'VERSION_CONFLICT', 'Order version has changed.');
          }
          if (order.status !== 'APPROVED' && order.status !== 'PARTIALLY_CANCELLED') {
            throw new AppError(
              409,
              'INVALID_ORDER_STATE',
              `Cannot cancel remainder for order in status '${order.status}'.`
            );
          }

          const now = nowIso();
          const eventKey = opsRepo.nextId('res-rel');
          let leg = 0;
          let remainingExposureBig = 0n;
          let remainingReservedAny = false;
          const nextLines = [];

          for (const line of order.lines) {
            const reservedBig = parseDecimal(line.reservedQty, QTY_SCALE);
            const shippedBig = parseDecimal(line.shippedQty ?? '0', QTY_SCALE);
            const releaseBig = reservedBig - shippedBig;

            if (releaseBig > 0n) {
              leg += 1;
              const bal = await opsRepo.getBalance(companyId, order.godown, line.sku);
              const nextBalReserved = parseDecimal(bal.reserved, QTY_SCALE) - releaseBig;
              await opsRepo.setBalance({
                ...bal,
                reserved: fmtQty(nextBalReserved < 0n ? 0n : nextBalReserved),
              });

              await opsRepo.appendMovement({
                companyId,
                godown: order.godown,
                sku: line.sku,
                eventKey,
                legNumber: leg,
                kind: 'RESERVATION_RELEASE',
                actorRef,
                occurredAt: now,
                sellableDelta: '0',
                reservedDelta: fmtQty(-releaseBig),
                damagedDelta: '0',
                inTransitDelta: '0',
                poPendingDelta: '0',
                note: order.id,
              });
            }

            const newCancelled = parseDecimal(line.cancelledQty ?? '0', QTY_SCALE) + (releaseBig > 0n ? releaseBig : 0n);
            const newReserved = shippedBig;
            if (newReserved > 0n) {
              remainingReservedAny = true;
              const rateBig = parseDecimal(line.rateSnapshot, MONEY_SCALE);
              remainingExposureBig += computeLineAmountBig(newReserved, rateBig);
            }

            nextLines.push({
              ...line,
              reservedQty: fmtQty(newReserved),
              cancelledQty: fmtQty(newCancelled),
            });
          }

          const updated = await opsRepo.saveOrder({
            ...order,
            status: remainingReservedAny ? 'PARTIALLY_CANCELLED' : 'CANCELLED',
            version: order.version + 1,
            lines: nextLines,
            reservedAmount: fmtMoney(remainingExposureBig),
            exposureAmount: fmtMoney(remainingExposureBig),
            decisions: [
              ...order.decisions,
              {
                action: 'CANCEL_REMAINDER',
                actorRef,
                reason: typeof reason === 'string' && reason.trim() ? reason.trim() : null,
                releasedAt: now,
                at: now,
              },
            ],
            updatedAt: now,
          });

          return { order: updated };
        }
      );
    },
  };
}
