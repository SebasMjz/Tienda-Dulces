import { getDb, isTauri } from './db';
import type { StockEntry } from '@/types';
import { auditService } from './auditService';

let memoryStockEntries: StockEntry[] = [];

export const stockService = {
  async getAll(): Promise<StockEntry[]> {
    if (!isTauri()) {
      return [...memoryStockEntries];
    }
    try {
      const db = await getDb();
      const rows = await db.select<{
        id: string;
        product_id: string;
        product_name: string;
        date: string;
        time: string;
        quantity: number;
        previous_stock: number;
        new_stock: number;
        previous_cost: number;
        new_cost: number;
        previous_price: number;
        new_price: number;
        note: string | null;
        user: string;
      }[]>('SELECT * FROM stock_entries ORDER BY date DESC, time DESC LIMIT 200');

      return rows.map((r) => ({
        id: r.id,
        productId: r.product_id,
        productName: r.product_name,
        date: r.date,
        time: r.time,
        quantity: r.quantity,
        previousStock: r.previous_stock,
        newStock: r.new_stock,
        previousCost: r.previous_cost,
        newCost: r.new_cost,
        previousPrice: r.previous_price,
        newPrice: r.new_price,
        note: r.note || undefined,
        user: r.user,
      }));
    } catch (err) {
      console.error('Error al obtener historial de stock:', err);
      return [...memoryStockEntries];
    }
  },

  async recordEntry(entry: StockEntry): Promise<void> {
    memoryStockEntries = [entry, ...memoryStockEntries];

    if (isTauri()) {
      try {
        const db = await getDb();
        await db.execute(
          `INSERT INTO stock_entries (
            id, product_id, product_name, date, time, quantity,
            previous_stock, new_stock, previous_cost, new_cost,
            previous_price, new_price, note, user
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
          [
            entry.id,
            entry.productId,
            entry.productName,
            entry.date,
            entry.time,
            entry.quantity,
            entry.previousStock,
            entry.newStock,
            entry.previousCost,
            entry.newCost,
            entry.previousPrice,
            entry.newPrice,
            entry.note || null,
            entry.user,
          ]
        );
      } catch (err) {
        console.error('Error al guardar entrada de stock en SQLite:', err);
      }
    }

    // Registrar en auditoría
    await auditService.log(
      'ENTRADA_STOCK',
      `Ingreso de +${entry.quantity} uds de "${entry.productName}". Costo: Bs ${entry.previousCost.toFixed(2)} → Bs ${entry.newCost.toFixed(2)} | Venta: Bs ${entry.previousPrice.toFixed(2)} → Bs ${entry.newPrice.toFixed(2)}. ${entry.note ? `Nota: ${entry.note}` : ''}`,
      entry.user,
      'product',
      entry.productId
    );
  },
};
