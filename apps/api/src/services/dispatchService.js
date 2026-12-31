import { parseDecimal } from '@vyapaar/domain';
import { AppError } from '../middleware/errorHandler.js';
import { QTY_SCALE, fmtQty, parseQty, payloadDigest, requireText } from './validation.js';

function sanitizeProofs(proofs = [], now) {
  if (!Array.isArray(proofs)) {
    throw new AppError(400, 'INVALID_INPUT', 'proofs must be an array.');
  }
  return proofs.map((p) => ({
    storageKey: requireText(p?.storageKey, 'proof.storageKey'),
    digest: requireText(p?.digest, 'proof.digest'),
    mediaType: requireText(p?.mediaType, 'proof.mediaType'),
    capturedAt: typeof p?.capturedAt === 'string' && p.capturedAt.trim() ? p.capturedAt.trim() : now,
  }));
}

export function createDispatchService({ financeRepo, opsRepo, clock = () => new Date() }) {
  const nowIso = () => clock().toISOString();

  return {
    async listTrips({ companyId, orderId, status }) {
      const items = await financeRepo.listTrips({ companyId, orderId, status });
      return { items };
    },

    async getTrip({ companyId, tripId }) {
      const trip = await financeRepo.getTrip(companyId, tripId);
      if (!trip) {
        throw new AppError(404, 'NOT_FOUND', 'Dispatch trip not found.');
      }
      const deliveries = await financeRepo.listDeliveries({ companyId, tripId });
      return { trip, deliveries };
    },

    async recordDispatch({
      companyId,
      orderId = null,
      godown = null,
      vehicleNo,
      grossKg,
      tareKg,
      lines,
      proofs = [],
      allowExcess = false,
      expectedOrderVersion = undefined,
      actorRef,
      role = undefined,
      idempotencyKey,
    }) {
      if (allowExcess && role !== 'OWNER') {
        throw new AppError(403, 'FORBIDDEN', 'Only OWNER may authorize an excess-load dispatch.');
      }
      const vehicle = requireText(vehicleNo, 'vehicleNo');
      const gross = parseQty(grossKg, 'grossKg');
      const tare = parseQty(tareKg, 'tareKg', { allowZero: true });

      if (gross <= tare) {
        throw new AppError(422, 'INVALID_WEIGHT', 'grossKg must be greater than tareKg.');
      }
      const net = gross - tare;

      if (!Array.isArray(lines) || lines.length === 0) {
        throw new AppError(400, 'INVALID_INPUT', 'Dispatch must include at least one allocation line.');
      }

      const parsedLines = lines.map((raw) => ({
        orderId: typeof raw?.orderId === 'string' && raw.orderId.trim() ? raw.orderId.trim() : orderId,
        sku: requireText(raw?.sku, 'line.sku'),
        godown: typeof raw?.godown === 'string' && raw.godown.trim() ? raw.godown.trim() : godown,
        qtyBig: parseQty(raw?.qty, 'line.qty'),
        expectedOrderVersion:
          raw?.expectedOrderVersion !== undefined ? raw.expectedOrderVersion : expectedOrderVersion,
      }));

      // T19: Mixed-load allocation sum must equal netKg exactly.
      let allocated = 0n;
      for (const l of parsedLines) {
        allocated += l.qtyBig;
      }
      if (allocated !== net) {
        const diff = net - allocated;
        const absDiff = diff < 0n ? -diff : diff;
        const label = diff > 0n ? 'unallocated' : 'over-allocated';
        throw new AppError(
          422,
          'WEIGHT_ALLOCATION_MISMATCH',
          `Allocated ${fmtQty(allocated)} kg does not equal net ${fmtQty(net)} kg (${fmtQty(absDiff)} kg ${label}).`
        );
      }

      const canonicalPayload = {
        orderId,
        godown,
        vehicleNo: vehicle,
        grossKg: fmtQty(gross),
        tareKg: fmtQty(tare),
        allowExcess: Boolean(allowExcess),
        expectedOrderVersion: expectedOrderVersion ?? null,
        lines: parsedLines.map((l) => ({
          orderId: l.orderId ?? null,
          sku: l.sku,
          godown: l.godown ?? null,
          qty: fmtQty(l.qtyBig),
          expectedOrderVersion: l.expectedOrderVersion ?? null,
        })),
        proofs,
      };

      return financeRepo.withCompanyLock(companyId, async () => {
        // T20: Scoped idempotency replay / conflict detection.
        let digest = null;
        if (idempotencyKey) {
          digest = payloadDigest(canonicalPayload);
          const existing = await financeRepo.getIdempotency(companyId, actorRef, 'dispatch.record', idempotencyKey);
          if (existing) {
            if (existing.digest !== digest) {
              throw new AppError(409, 'KEY_REUSED', 'Idempotency-Key already used with a different payload.');
            }
            return { ...existing.body, replayed: true };
          }
        }

        const execute = async () => {
          const now = nowIso();
          const proofRecords = sanitizeProofs(proofs, now);

          // Pre-validate all referenced orders and balances before mutating state.
          const orderMap = new Map();
          for (const l of parsedLines) {
            if (l.orderId && !orderMap.has(l.orderId)) {
              const ord = await opsRepo.getOrder(companyId, l.orderId);
              if (!ord) {
                throw new AppError(404, 'NOT_FOUND', `Order '${l.orderId}' not found.`);
              }
              if (l.expectedOrderVersion !== undefined) {
                if (!Number.isSafeInteger(l.expectedOrderVersion) || l.expectedOrderVersion < 1) {
                  throw new AppError(400, 'INVALID_INPUT', 'expectedOrderVersion must be a positive integer.');
                }
                if (ord.version !== l.expectedOrderVersion) {
                  throw new AppError(409, 'VERSION_CONFLICT', `Order '${l.orderId}' version has changed.`);
                }
              }
              if (ord.status !== 'APPROVED' && ord.status !== 'PARTIALLY_CANCELLED') {
                throw new AppError(
                  409,
                  'INVALID_ORDER_STATE',
                  `Cannot dispatch against order '${l.orderId}' in status '${ord.status}'.`
                );
              }
              orderMap.set(l.orderId, ord);
            }
          }

          // Group demand per order+sku to catch T21 excess load and per godown+sku for stock checks.
          const orderSkuDemand = new Map();
          const stockDemand = new Map();

          for (const l of parsedLines) {
            if (l.orderId) {
              const ord = orderMap.get(l.orderId);
              const lineIdx = ord.lines.findIndex((ol) => ol.sku === l.sku);
              if (lineIdx === -1) {
                throw new AppError(404, 'NOT_FOUND', `SKU '${l.sku}' not found on order '${l.orderId}'.`);
              }
              const key = `${l.orderId}\0${l.sku}`;
              orderSkuDemand.set(key, (orderSkuDemand.get(key) ?? 0n) + l.qtyBig);
              l.resolvedGodown = l.godown || ord.godown;
            } else {
              if (!l.godown) {
                throw new AppError(400, 'INVALID_INPUT', 'godown is required for dispatch lines without an orderId.');
              }
              l.resolvedGodown = l.godown;
            }
            const sKey = `${l.resolvedGodown}\0${l.sku}`;
            stockDemand.set(sKey, (stockDemand.get(sKey) ?? 0n) + l.qtyBig);
          }

          // T21: Reject excess load over remaining approved/reserved order qty unless allowExcess=true.
          for (const [key, qtyBig] of orderSkuDemand.entries()) {
            const [oid, sku] = key.split('\0');
            const ord = orderMap.get(oid);
            const ol = ord.lines.find((line) => line.sku === sku);
            const reserved = parseDecimal(ol.reservedQty ?? '0', QTY_SCALE);
            const shipped = parseDecimal(ol.shippedQty ?? '0', QTY_SCALE);
            const remaining = reserved - shipped;
            if (qtyBig > remaining && !allowExcess) {
              throw new AppError(
                409,
                'EXCESS_LOAD_HOLD',
                `Dispatch qty ${fmtQty(qtyBig)} exceeds remaining approved qty ${fmtQty(remaining)} for order '${oid}' SKU '${sku}'.`
              );
            }
          }

          // Ensure physical sellable stock is sufficient.
          for (const [sKey, qtyBig] of stockDemand.entries()) {
            const [g, sku] = sKey.split('\0');
            const bal = await opsRepo.getBalance(companyId, g, sku);
            const sellable = parseDecimal(bal.sellable, QTY_SCALE);
            if (sellable < qtyBig) {
              throw new AppError(
                409,
                'INSUFFICIENT_STOCK',
                `Insufficient physical stock for SKU '${sku}' in godown '${g}'.`
              );
            }
          }

          // Commit: consume reservation + reduce physical stock ONCE per line, append DISPATCH movement.
          const eventKey = financeRepo.nextId('dsp-evt');
          const dispatchLines = [];
          const movements = [];
          let leg = 0;

          for (const l of parsedLines) {
            leg += 1;
            const bal = await opsRepo.getBalance(companyId, l.resolvedGodown, l.sku);
            let reservedToConsume = 0n;

            if (l.orderId) {
              const ord = orderMap.get(l.orderId);
              const ol = ord.lines.find((line) => line.sku === l.sku);
              const ordReserved = parseDecimal(ol.reservedQty ?? '0', QTY_SCALE);
              const ordShipped = parseDecimal(ol.shippedQty ?? '0', QTY_SCALE);
              const remainingRes = ordReserved - ordShipped;
              if (remainingRes > 0n) {
                reservedToConsume = l.qtyBig <= remainingRes ? l.qtyBig : remainingRes;
              }
              ol.shippedQty = fmtQty(ordShipped + l.qtyBig);
            }

            const nextSellable = parseDecimal(bal.sellable, QTY_SCALE) - l.qtyBig;
            const nextReservedRaw = parseDecimal(bal.reserved, QTY_SCALE) - reservedToConsume;
            const nextReserved = nextReservedRaw < 0n ? 0n : nextReservedRaw;

            await opsRepo.setBalance({
              ...bal,
              sellable: fmtQty(nextSellable),
              reserved: fmtQty(nextReserved),
            });

            const mov = await opsRepo.appendMovement({
              companyId,
              godown: l.resolvedGodown,
              sku: l.sku,
              eventKey,
              legNumber: leg,
              kind: 'DISPATCH',
              actorRef,
              occurredAt: now,
              sellableDelta: fmtQty(-l.qtyBig),
              reservedDelta: fmtQty(-reservedToConsume),
              damagedDelta: '0',
              inTransitDelta: '0',
              poPendingDelta: '0',
              note: l.orderId ?? vehicle,
            });
            movements.push(mov);

            dispatchLines.push({
              id: financeRepo.nextId('dl'),
              orderId: l.orderId ?? null,
              godown: l.resolvedGodown,
              sku: l.sku,
              qty: fmtQty(l.qtyBig),
              acceptedQty: '0',
              disputedQty: '0',
              invoicedQty: '0',
            });
          }

          // Persist updated order versions.
          for (const ord of orderMap.values()) {
            await opsRepo.saveOrder({
              ...ord,
              version: ord.version + 1,
              updatedAt: now,
            });
          }

          const trip = await financeRepo.saveTrip({
            id: financeRepo.nextId('trp'),
            companyId,
            orderId: orderId ?? parsedLines[0].orderId ?? null,
            vehicleNo: vehicle,
            grossKg: fmtQty(gross),
            tareKg: fmtQty(tare),
            netKg: fmtQty(net),
            allowExcess: Boolean(allowExcess),
            status: 'DISPATCHED',
            version: 1,
            dispatchLines,
            proofs: proofRecords,
            dispatchedBy: actorRef,
            dispatchedAt: now,
          });

          return { trip, movements };
        };

        const result = await opsRepo.withCompanyLock(companyId, execute);

        if (idempotencyKey) {
          await financeRepo.saveIdempotency(companyId, actorRef, 'dispatch.record', idempotencyKey, {
            digest,
            status: 201,
            body: result,
          });
        }

        return result;
      });
    },

    async recordDelivery({ companyId, tripId, lines, note = null, actorRef }) {
      if (!Array.isArray(lines) || lines.length === 0) {
        throw new AppError(400, 'INVALID_INPUT', 'Delivery must include at least one line.');
      }

      return financeRepo.withCompanyLock(companyId, async () => {
        const trip = await financeRepo.getTrip(companyId, tripId);
        if (!trip) {
          throw new AppError(404, 'NOT_FOUND', 'Dispatch trip not found.');
        }

        const deliveryLines = [];
        let hasDispute = false;
        let allAccounted = true;

        for (const raw of lines) {
          const lineId = requireText(raw?.dispatchLineId, 'line.dispatchLineId');
          const dl = trip.dispatchLines.find((item) => item.id === lineId);
          if (!dl) {
            throw new AppError(404, 'NOT_FOUND', `Dispatch line '${lineId}' not found on trip '${tripId}'.`);
          }

          const accepted = parseQty(raw?.acceptedQty, 'line.acceptedQty', { allowZero: true });
          const disputed = parseQty(raw?.disputedQty ?? '0', 'line.disputedQty', { allowZero: true });
          const total = parseDecimal(dl.qty, QTY_SCALE);
          const alreadyAccepted = parseDecimal(dl.acceptedQty, QTY_SCALE);
          const alreadyDisputed = parseDecimal(dl.disputedQty, QTY_SCALE);

          if (alreadyAccepted + alreadyDisputed + accepted + disputed > total) {
            throw new AppError(
              409,
              'OVER_DELIVERY',
              `Accepted + disputed qty exceeds dispatched qty ${fmtQty(total)} for line '${lineId}'.`
            );
          }

          dl.acceptedQty = fmtQty(alreadyAccepted + accepted);
          dl.disputedQty = fmtQty(alreadyDisputed + disputed);
          if (disputed > 0n) hasDispute = true;

          deliveryLines.push({
            dispatchLineId: lineId,
            sku: dl.sku,
            acceptedQty: fmtQty(accepted),
            disputedQty: fmtQty(disputed),
            reason: typeof raw?.reason === 'string' && raw.reason.trim() ? raw.reason.trim() : null,
          });
        }

        for (const dl of trip.dispatchLines) {
          const accounted = parseDecimal(dl.acceptedQty, QTY_SCALE) + parseDecimal(dl.disputedQty, QTY_SCALE);
          if (accounted < parseDecimal(dl.qty, QTY_SCALE)) {
            allAccounted = false;
          }
          if (parseDecimal(dl.disputedQty, QTY_SCALE) > 0n) {
            hasDispute = true;
          }
        }

        const now = nowIso();
        // T22: NEVER automatically increase physical stock on dispute.
        const delivery = await financeRepo.saveDelivery({
          id: financeRepo.nextId('del'),
          companyId,
          tripId,
          lines: deliveryLines,
          note: typeof note === 'string' && note.trim() ? note.trim() : null,
          recordedBy: actorRef,
          recordedAt: now,
        });

        const nextStatus = hasDispute
          ? 'DISPUTED'
          : allAccounted
            ? 'DELIVERED'
            : 'PARTIALLY_DELIVERED';

        const updatedTrip = await financeRepo.saveTrip({
          ...trip,
          status: nextStatus,
          version: trip.version + 1,
        });

        return { trip: updatedTrip, delivery };
      });
    },
  };
}
