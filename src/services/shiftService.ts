import { getDb, isTauri } from './db';
import type { CashShift, CashMovement, DenominationCount } from '@/types';
import { auditService } from './auditService';

let memoryCurrentShift: CashShift | null = null;
let memoryClosedShifts: CashShift[] = [];

export const shiftService = {
  async getCurrentShift(): Promise<CashShift | null> {
    if (!isTauri()) {
      return memoryCurrentShift;
    }
    const db = await getDb();
    const rows = await db.select<{
      id: string;
      cash_register: string;
      branch: string;
      cashier: string;
      cashier_id: string;
      date: string;
      opening_time: string;
      closing_time: string | null;
      opening_amount: number;
      status: string;
      notes: string | null;
    }[]>("SELECT * FROM cash_shifts WHERE status = 'Abierta' ORDER BY opening_time DESC LIMIT 1");

    if (rows.length === 0) return null;
    const r = rows[0];

    const movementsRows = await db.select<{
      id: string;
      time: string;
      type: string;
      description: string;
      payment_method: string | null;
      amount: number;
      user: string;
    }[]>('SELECT * FROM cash_movements WHERE shift_id = $1 ORDER BY time ASC', [r.id]);

    const movements: CashMovement[] = movementsRows.map((m) => ({
      id: m.id,
      time: m.time,
      type: m.type as CashMovement['type'],
      description: m.description,
      paymentMethod: (m.payment_method as CashMovement['paymentMethod']) || undefined,
      amount: m.amount,
      user: m.user,
    }));

    return {
      id: r.id,
      cashRegister: r.cash_register,
      branch: r.branch,
      cashier: r.cashier,
      cashierId: r.cashier_id,
      date: r.date,
      openingTime: r.opening_time,
      closingTime: r.closing_time || undefined,
      openingAmount: r.opening_amount,
      status: 'Abierta',
      movements,
      notes: r.notes || undefined,
    };
  },

  async getClosedShifts(): Promise<CashShift[]> {
    if (!isTauri()) {
      return [...memoryClosedShifts];
    }
    const db = await getDb();
    const rows = await db.select<{
      id: string;
      cash_register: string;
      branch: string;
      cashier: string;
      cashier_id: string;
      date: string;
      opening_time: string;
      closing_time: string | null;
      opening_amount: number;
      status: string;
      counted_cash: number | null;
      expected_cash: number | null;
      difference: number | null;
      counted_card: number | null;
      expected_card: number | null;
      card_difference: number | null;
      card_reference: string | null;
      counted_qr: number | null;
      expected_qr: number | null;
      qr_difference: number | null;
      qr_reference: string | null;
      notes: string | null;
      denomination_breakdown_json: string | null;
    }[]>("SELECT * FROM cash_shifts WHERE status = 'Cerrada' ORDER BY date DESC, opening_time DESC");

    const result: CashShift[] = [];
    for (const r of rows) {
      const movementsRows = await db.select<{
        id: string;
        time: string;
        type: string;
        description: string;
        payment_method: string | null;
        amount: number;
        user: string;
      }[]>('SELECT * FROM cash_movements WHERE shift_id = $1 ORDER BY time ASC', [r.id]);

      result.push({
        id: r.id,
        cashRegister: r.cash_register,
        branch: r.branch,
        cashier: r.cashier,
        cashierId: r.cashier_id,
        date: r.date,
        openingTime: r.opening_time,
        closingTime: r.closing_time || undefined,
        openingAmount: r.opening_amount,
        status: 'Cerrada',
        countedCash: r.counted_cash ?? undefined,
        expectedCash: r.expected_cash ?? undefined,
        difference: r.difference ?? undefined,
        countedCard: r.counted_card ?? undefined,
        expectedCard: r.expected_card ?? undefined,
        cardDifference: r.card_difference ?? undefined,
        cardReference: r.card_reference ?? undefined,
        countedQr: r.counted_qr ?? undefined,
        expectedQr: r.expected_qr ?? undefined,
        qrDifference: r.qr_difference ?? undefined,
        qrReference: r.qr_reference ?? undefined,
        notes: r.notes ?? undefined,
        denominationBreakdown: r.denomination_breakdown_json
          ? (JSON.parse(r.denomination_breakdown_json) as DenominationCount[])
          : undefined,
        movements: movementsRows.map((m) => ({
          id: m.id,
          time: m.time,
          type: m.type as CashMovement['type'],
          description: m.description,
          paymentMethod: (m.payment_method as CashMovement['paymentMethod']) || undefined,
          amount: m.amount,
          user: m.user,
        })),
      });
    }

    return result;
  },

  async openShift(shift: CashShift): Promise<void> {
    if (!isTauri()) {
      memoryCurrentShift = shift;
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO cash_shifts (id, cash_register, branch, cashier, cashier_id, date, opening_time, opening_amount, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'Abierta')`,
      [
        shift.id,
        shift.cashRegister,
        shift.branch,
        shift.cashier,
        shift.cashierId,
        shift.date,
        shift.openingTime,
        shift.openingAmount,
      ]
    );

    for (const m of shift.movements) {
      await db.execute(
        `INSERT INTO cash_movements (id, shift_id, time, type, description, payment_method, amount, user)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [m.id, shift.id, m.time, m.type, m.description, m.paymentMethod || null, m.amount, m.user]
      );
    }
  },

  async addMovement(shiftId: string, movement: CashMovement): Promise<void> {
    if (!isTauri()) {
      if (memoryCurrentShift && memoryCurrentShift.id === shiftId) {
        memoryCurrentShift = {
          ...memoryCurrentShift,
          movements: [...memoryCurrentShift.movements, movement],
        };
      }
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO cash_movements (id, shift_id, time, type, description, payment_method, amount, user)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        movement.id,
        shiftId,
        movement.time,
        movement.type,
        movement.description,
        movement.paymentMethod || null,
        movement.amount,
        movement.user,
      ]
    );
  },

  async getPendingPrintsCount(): Promise<number> {
    if (!isTauri()) return 0;
    try {
      const db = await getDb();
      const rows = await db.select<Record<string, unknown>[]>(
        "SELECT count(*) as count FROM pending_print_jobs WHERE status = 'pending'"
      );
      const firstRow = rows[0] || {};
      return Number(Object.values(firstRow)[0] ?? 0);
    } catch {
      return 0;
    }
  },

  async closeShift(shift: CashShift): Promise<void> {
    const pendingCount = await this.getPendingPrintsCount();
    if (pendingCount > 0) {
      throw new Error(
        `No se puede cerrar la caja: Existen ${pendingCount} impresión(es) pendiente(s) de cobro. Debe cobrarlas o descartarlas antes de arquear.`
      );
    }

    if (!isTauri()) {
      memoryClosedShifts = [shift, ...memoryClosedShifts];
      memoryCurrentShift = null;
      return;
    }

    const db = await getDb();
    await db.execute(
      `UPDATE cash_shifts SET
         closing_time = $1,
         status = 'Cerrada',
         counted_cash = $2,
         expected_cash = $3,
         difference = $4,
         counted_card = $5,
         expected_card = $6,
         card_difference = $7,
         card_reference = $8,
         counted_qr = $9,
         expected_qr = $10,
         qr_difference = $11,
         qr_reference = $12,
         notes = $13,
         denomination_breakdown_json = $14
       WHERE id = $15`,
      [
        shift.closingTime || '',
        shift.countedCash ?? null,
        shift.expectedCash ?? null,
        shift.difference ?? null,
        shift.countedCard ?? null,
        shift.expectedCard ?? null,
        shift.cardDifference ?? null,
        shift.cardReference ?? null,
        shift.countedQr ?? null,
        shift.expectedQr ?? null,
        shift.qrDifference ?? null,
        shift.qrReference ?? null,
        shift.notes ?? null,
        shift.denominationBreakdown ? JSON.stringify(shift.denominationBreakdown) : null,
        shift.id,
      ]
    );
  },

  async reopenShift(shiftId: string, reason: string, user: string): Promise<CashShift | null> {
    // Validación: No permitir reabrir una caja anterior si ya hay una caja abierta
    const currentActive = await this.getCurrentShift();
    if (currentActive && currentActive.status === 'Abierta' && currentActive.id !== shiftId) {
      throw new Error(
        `No es posible reabrir la caja: Actualmente ya existe una caja abierta (${currentActive.cashRegister} - ${currentActive.cashier}). Debe cerrarse el turno activo antes de reabrir uno anterior.`
      );
    }
    if (!isTauri()) {
      const idx = memoryClosedShifts.findIndex((s) => s.id === shiftId);
      if (idx >= 0) {
        const closed = memoryClosedShifts[idx];
        const reopened: CashShift = {
          ...closed,
          status: 'Abierta',
          closingTime: undefined,
          notes: closed.notes ? `${closed.notes} | [Reabierta por ${user}: ${reason}]` : `[Reabierta por ${user}: ${reason}]`,
        };
        memoryClosedShifts.splice(idx, 1);
        memoryCurrentShift = reopened;
        await auditService.log(
          'REAPERTURA_CAJA',
          `Reapertura de turno ${reopened.cashRegister} (#${reopened.id}) por ${user}. Motivo: ${reason}`,
          user,
          'shift',
          reopened.id
        );
        return reopened;
      }
      return null;
    }

    const db = await getDb();
    const existing = await db.select<{ notes: string | null }[]>('SELECT notes FROM cash_shifts WHERE id = $1', [shiftId]);
    const currentNotes = existing[0]?.notes || '';
    const updatedNotes = currentNotes ? `${currentNotes} | [Reabierta por ${user}: ${reason}]` : `[Reabierta por ${user}: ${reason}]`;

    await db.execute(
      `UPDATE cash_shifts SET status = 'Abierta', closing_time = NULL, notes = $1 WHERE id = $2`,
      [updatedNotes, shiftId]
    );

    await auditService.log(
      'REAPERTURA_CAJA',
      `Reapertura de turno (#${shiftId}) por ${user}. Motivo: ${reason}`,
      user,
      'shift',
      shiftId
    );

    return this.getCurrentShift();
  },
};
