import { getDb, isTauri } from './db';
import type { Transaction, CartItem } from '@/types';
import { productService } from './productService';
import { shiftService } from './shiftService';
import { auditService } from './auditService';

let memoryTransactions: Transaction[] = [];

export const salesService = {
  async getAll(): Promise<Transaction[]> {
    if (!isTauri()) {
      return [...memoryTransactions];
    }
    const db = await getDb();
    const rows = await db.select<{
      id: string;
      ticket_number: string;
      date: string;
      time: string;
      cashier: string;
      items_json: string;
      subtotal: number;
      discount: number;
      total: number;
      payment_method: string;
      cash_received: number | null;
      change: number | null;
      payment_reference: string | null;
      status: string;
      shift_id: string | null;
      cancel_reason: string | null;
      cancelled_at: string | null;
      cancelled_by: string | null;
      sale_type: string | null;
      external_job_ref: string | null;
    }[]>('SELECT * FROM transactions ORDER BY date DESC, time DESC');

    return rows.map((r) => ({
      id: r.id,
      ticketNumber: r.ticket_number,
      date: r.date,
      time: r.time,
      cashier: r.cashier,
      items: JSON.parse(r.items_json),
      subtotal: r.subtotal,
      discount: r.discount,
      total: r.total,
      paymentMethod: r.payment_method as Transaction['paymentMethod'],
      cashReceived: r.cash_received ?? undefined,
      change: r.change ?? undefined,
      paymentReference: r.payment_reference ?? undefined,
      status: r.status as Transaction['status'],
      shiftId: r.shift_id ?? undefined,
      cancelReason: r.cancel_reason ?? undefined,
      cancelledAt: r.cancelled_at ?? undefined,
      cancelledBy: r.cancelled_by ?? undefined,
      saleType: (r.sale_type as Transaction['saleType']) || 'standard',
      externalJobRef: r.external_job_ref ?? undefined,
    }));
  },

  async processCheckout(
    transaction: Transaction,
    cartItems: CartItem[],
    currentShiftId?: string | null
  ): Promise<void> {
    transaction.shiftId = currentShiftId || undefined;

    if (!isTauri()) {
      memoryTransactions = [transaction, ...memoryTransactions];
      for (const item of cartItems) {
        if (!item.product.isService) {
          await productService.updateStock(item.product.id, item.quantity);
        }
      }
      return;
    }

    const db = await getDb();

    // 1. Guardar transacción vinculada al turno de caja actual
    await db.execute(
      `INSERT INTO transactions (
         id, ticket_number, date, time, cashier, items_json, subtotal,
         discount, total, payment_method, cash_received, change, payment_reference, status, shift_id,
         sale_type, external_job_ref
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        transaction.id,
        transaction.ticketNumber,
        transaction.date,
        transaction.time,
        transaction.cashier,
        JSON.stringify(transaction.items),
        transaction.subtotal,
        transaction.discount,
        transaction.total,
        transaction.paymentMethod,
        transaction.cashReceived ?? null,
        transaction.change ?? null,
        transaction.paymentReference ?? null,
        transaction.status,
        currentShiftId ?? null,
        transaction.saleType ?? 'standard',
        transaction.externalJobRef ?? null,
      ]
    );

    // 2. Descontar inventario atómicamente solo para productos que no son servicios puros
    for (const item of cartItems) {
      if (!item.product.isService) {
        await db.execute('UPDATE products SET stock = MAX(0, stock - $1) WHERE id = $2', [
          item.quantity,
          item.product.id,
        ]);
      }
    }

    // 3. Registrar movimiento de turno si la caja está abierta
    if (currentShiftId) {
      const ref = transaction.paymentReference ? ` · Ref: ${transaction.paymentReference}` : '';
      const desc =
        transaction.paymentMethod === 'Efectivo'
          ? `Ticket ${transaction.ticketNumber} · Efectivo`
          : `Ticket ${transaction.ticketNumber} · ${transaction.paymentMethod}${ref}`;

      await shiftService.addMovement(currentShiftId, {
        id: `m${Date.now()}`,
        time: transaction.time,
        type: 'Venta',
        description: desc,
        paymentMethod: transaction.paymentMethod,
        amount: transaction.total,
        user: transaction.cashier,
      });
    }
  },

  async cancelTransaction(
    transactionId: string,
    reason: string,
    user: string,
    currentShiftId?: string | null
  ): Promise<Transaction | null> {
    const now = new Date().toLocaleString('es-BO');

    if (!isTauri()) {
      const targetTx = memoryTransactions.find((t) => t.id === transactionId);
      if (targetTx) {
        targetTx.status = 'Cancelada';
        targetTx.cancelReason = reason;
        targetTx.cancelledAt = now;
        targetTx.cancelledBy = user;

        // Revertir inventario en memoria
        for (const it of targetTx.items) {
          const prods = await productService.getAll();
          const match = prods.find((p) => p.name.toLowerCase() === it.name.toLowerCase());
          if (match) {
            await productService.restoreStock(match.id, it.quantity);
          }
        }

        await auditService.log(
          'VENTA_CANCELADA',
          `Venta Ticket #${targetTx.ticketNumber} (Bs ${targetTx.total.toFixed(2)}) cancelada por ${user}. Motivo: ${reason}`,
          user,
          'transaction',
          targetTx.id
        );
      }
      return targetTx ?? null;
    }

    const db = await getDb();
    const rows = await db.select<{
      id: string;
      ticket_number: string;
      items_json: string;
      total: number;
      payment_method: string;
    }[]>('SELECT id, ticket_number, items_json, total, payment_method FROM transactions WHERE id = $1', [transactionId]);

    if (rows.length === 0) return null;
    const r = rows[0];
    const items: { name: string; quantity: number; price: number }[] = JSON.parse(r.items_json);

    // 1. Actualizar estado y motivo en SQLite
    await db.execute(
      `UPDATE transactions 
       SET status = 'Cancelada', cancel_reason = $1, cancelled_at = $2, cancelled_by = $3 
       WHERE id = $4`,
      [reason, now, user, transactionId]
    );

    // 2. Revertir inventario en SQLite (sumar de vuelta el stock)
    for (const it of items) {
      await db.execute(
        'UPDATE products SET stock = stock + $1 WHERE name = $2',
        [it.quantity, it.name]
      );
    }

    // 3. Si fue en efectivo y hay turno abierto, registrar movimiento de ajuste
    if (r.payment_method === 'Efectivo' && currentShiftId) {
      await shiftService.addMovement(currentShiftId, {
        id: `m_rev_${Date.now()}`,
        time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
        type: 'Retiro',
        description: `Cancelación Ticket #${r.ticket_number} (Devolución): ${reason}`,
        paymentMethod: 'Efectivo',
        amount: -r.total,
        user,
      });
    }

    // 4. Auditoría
    await auditService.log(
      'VENTA_CANCELADA',
      `Venta Ticket #${r.ticket_number} (Bs ${r.total.toFixed(2)}) cancelada por ${user}. Motivo: ${reason}`,
      user,
      'transaction',
      r.id
    );

    return {
      id: r.id,
      ticketNumber: r.ticket_number,
      date: '',
      time: '',
      cashier: '',
      items,
      subtotal: r.total,
      discount: 0,
      total: r.total,
      paymentMethod: r.payment_method as Transaction['paymentMethod'],
      status: 'Cancelada',
      cancelReason: reason,
      cancelledAt: now,
      cancelledBy: user,
    };
  },

  async updateTransaction(
    transactionId: string,
    updates: {
      paymentMethod: Transaction['paymentMethod'];
      paymentReference?: string;
    },
    reason: string,
    user: string,
    currentShiftId?: string | null
  ): Promise<Transaction | null> {
    if (!isTauri()) {
      const tx = memoryTransactions.find((t) => t.id === transactionId);
      if (tx) {
        const oldMethod = tx.paymentMethod;
        tx.paymentMethod = updates.paymentMethod;
        tx.paymentReference = updates.paymentReference;

        await auditService.log(
          'MODIFICACION_VENTA',
          `Venta #${tx.ticketNumber} modificada por ${user}. Método cambiado de ${oldMethod} a ${updates.paymentMethod}. Motivo: ${reason}`,
          user,
          'transaction',
          tx.id
        );
      }
      return tx ?? null;
    }

    const db = await getDb();
    const rows = await db.select<{
      id: string;
      ticket_number: string;
      payment_method: string;
      total: number;
    }[]>('SELECT id, ticket_number, payment_method, total FROM transactions WHERE id = $1', [transactionId]);

    if (rows.length === 0) return null;
    const r = rows[0];
    const oldMethod = r.payment_method;

    await db.execute(
      `UPDATE transactions SET payment_method = $1, payment_reference = $2 WHERE id = $3`,
      [updates.paymentMethod, updates.paymentReference ?? null, transactionId]
    );

    if (currentShiftId) {
      await db.execute(
        `UPDATE cash_movements 
         SET payment_method = $1, description = 'Ticket ' || $2 || ' · ' || $1 || CASE WHEN $3 IS NOT NULL AND $3 != '' THEN ' · Ref: ' || $3 ELSE '' END
         WHERE shift_id = $4 AND description LIKE '%' || $2 || '%'`,
        [updates.paymentMethod, r.ticket_number, updates.paymentReference ?? null, currentShiftId]
      );
    }

    await auditService.log(
      'MODIFICACION_VENTA',
      `Venta #${r.ticket_number} modificada por ${user}. Método cambiado de ${oldMethod} a ${updates.paymentMethod}. Motivo: ${reason}`,
      user,
      'transaction',
      r.id
    );

    const all = await this.getAll();
    return all.find((t) => t.id === transactionId) ?? null;
  },
};

