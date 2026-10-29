import { getDb, isTauri } from './db';
import type { Product } from '@/types';
import { stockService } from './stockService';

let memoryProducts: Product[] = [];

export const productService = {
  async getAll(): Promise<Product[]> {
    if (!isTauri()) {
      return [...memoryProducts];
    }
    const db = await getDb();
    const rows = await db.select<{
      id: string;
      name: string;
      sku: string;
      barcode: string;
      category: string;
      cost: number;
      price: number;
      stock: number;
      min_stock: number;
      emoji: string;
      color: string;
      is_service?: number;
    }[]>('SELECT * FROM products ORDER BY name ASC');

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sku: r.sku,
      barcode: r.barcode,
      category: r.category as Product['category'],
      cost: r.cost,
      price: r.price,
      stock: r.stock,
      minStock: r.min_stock,
      emoji: r.emoji,
      color: r.color,
      isService: Boolean(r.is_service),
    }));
  },

  async save(product: Product): Promise<void> {
    if (!isTauri()) {
      const idx = memoryProducts.findIndex((p) => p.id === product.id);
      if (idx >= 0) memoryProducts[idx] = product;
      else memoryProducts.push(product);
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO products (id, name, sku, barcode, category, cost, price, stock, min_stock, emoji, color, is_service)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         sku = excluded.sku,
         barcode = excluded.barcode,
         category = excluded.category,
         cost = excluded.cost,
         price = excluded.price,
         stock = excluded.stock,
         min_stock = excluded.min_stock,
         emoji = excluded.emoji,
         color = excluded.color,
         is_service = excluded.is_service`,
      [
        product.id,
        product.name,
        product.sku,
        product.barcode,
        product.category,
        product.cost,
        product.price,
        product.stock,
        product.minStock,
        product.emoji,
        product.color,
        product.isService ? 1 : 0,
      ]
    );
  },

  async updateStock(productId: string, quantityDeducted: number): Promise<void> {
    if (!isTauri()) {
      memoryProducts = memoryProducts.map((p) =>
        p.id === productId ? { ...p, stock: Math.max(0, p.stock - quantityDeducted) } : p
      );
      return;
    }

    const db = await getDb();
    await db.execute('UPDATE products SET stock = MAX(0, stock - $1) WHERE id = $2', [
      quantityDeducted,
      productId,
    ]);
  },

  async restoreStock(productId: string, quantityToAdd: number): Promise<void> {
    if (!isTauri()) {
      memoryProducts = memoryProducts.map((p) =>
        p.id === productId ? { ...p, stock: p.stock + quantityToAdd } : p
      );
      return;
    }

    const db = await getDb();
    await db.execute('UPDATE products SET stock = stock + $1 WHERE id = $2', [
      quantityToAdd,
      productId,
    ]);
  },

  async replenishStock(
    productId: string,
    quantityToAdd: number,
    newCost: number,
    newPrice: number,
    provider?: string,
    note?: string,
    userName: string = 'Administrador'
  ): Promise<Product> {
    const all = await this.getAll();
    const current = all.find((p) => p.id === productId);
    const prevStock = current ? current.stock : 0;
    const prevCost = current ? current.cost : 0;
    const prevPrice = current ? current.price : 0;
    const newStock = prevStock + quantityToAdd;

    if (!isTauri()) {
      memoryProducts = memoryProducts.map((p) =>
        p.id === productId
          ? {
              ...p,
              stock: newStock,
              cost: newCost,
              price: newPrice,
            }
          : p
      );
    } else {
      const db = await getDb();
      await db.execute(
        'UPDATE products SET stock = stock + $1, cost = $2, price = $3 WHERE id = $4',
        [quantityToAdd, newCost, newPrice, productId]
      );
    }

    // Registrar en historial de stock para auditoría
    const now = new Date();
    await stockService.recordEntry({
      id: `se-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId,
      productName: current?.name || 'Producto',
      date: now.toISOString().split('T')[0],
      time: now.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      quantity: quantityToAdd,
      previousStock: prevStock,
      newStock,
      previousCost: prevCost,
      newCost,
      previousPrice: prevPrice,
      newPrice,
      note: note || provider ? `${provider ? `Prov: ${provider}. ` : ''}${note || ''}` : undefined,
      user: userName,
    });

    const updated: Product = current
      ? { ...current, stock: newStock, cost: newCost, price: newPrice }
      : {
          id: productId,
          name: 'Producto',
          sku: 'SKU',
          barcode: '',
          category: 'Chocolates',
          cost: newCost,
          price: newPrice,
          stock: newStock,
          minStock: 5,
          emoji: '📦',
          color: '#f59e0b',
        };

    return updated;
  },

  async replenishBatch(
    items: {
      productId: string;
      quantityToAdd: number;
      newCost: number;
      newPrice: number;
    }[],
    provider?: string,
    note?: string,
    userName: string = 'Administrador'
  ): Promise<Product[]> {
    const updatedProducts: Product[] = [];
    for (const item of items) {
      if (item.quantityToAdd > 0) {
        const updated = await this.replenishStock(
          item.productId,
          item.quantityToAdd,
          item.newCost,
          item.newPrice,
          provider,
          note,
          userName
        );
        updatedProducts.push(updated);
      }
    }
    return updatedProducts;
  },

  async getCategories(): Promise<string[]> {
    const defaults = ['Chocolates', 'Gomitas', 'Caramelos', 'Paletas', 'Bebidas', 'A granel'];
    if (!isTauri()) {
      return defaults;
    }
    try {
      const db = await getDb();
      const rows = await db.select<{ name: string }[]>('SELECT name FROM categories ORDER BY name ASC');
      if (!rows || rows.length === 0) return defaults;
      return rows.map((r) => r.name);
    } catch {
      return defaults;
    }
  },

  async addCategory(name: string): Promise<void> {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (isTauri()) {
      try {
        const db = await getDb();
        await db.execute('INSERT OR IGNORE INTO categories (name) VALUES ($1)', [trimmed]);
      } catch (err) {
        console.error('Error guardando categoría:', err);
      }
    }
  },

  async delete(productId: string): Promise<void> {
    if (!isTauri()) {
      memoryProducts = memoryProducts.filter((p) => p.id !== productId);
      return;
    }

    const db = await getDb();
    await db.execute('DELETE FROM products WHERE id = $1', [productId]);
  },
};
