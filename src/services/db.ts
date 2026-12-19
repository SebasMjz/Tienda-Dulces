import Database from '@tauri-apps/plugin-sql';

let dbInstance: Database | null = null;
let isInitPromise: Promise<Database> | null = null;

export const isTauri = (): boolean => {
  return typeof window !== 'undefined' && ('__TAURI_INTERNALS__' in window || '__TAURI__' in window);
};

export interface DbStatusInfo {
  connected: boolean;
  isNative: boolean;
  message: string;
  userCount: number;
}

export async function checkDbStatus(): Promise<DbStatusInfo> {
  const native = isTauri();
  if (!native) {
    return {
      connected: true,
      isNative: false,
      message: 'Modo Web (Memoria local activa)',
      userCount: 1,
    };
  }

  try {
    const db = await getDb();
    const rows = await db.select<Record<string, unknown>[]>('SELECT count(*) as count FROM users');
    const firstRow = rows[0] || {};
    const countVal = Object.values(firstRow)[0];
    const count = Number(countVal ?? 0);
    return {
      connected: true,
      isNative: true,
      message: `SQLite Conectado (dulzzi.db) · ${count} usuario(s) listos`,
      userCount: count,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      connected: false,
      isNative: true,
      message: `Error SQLite: ${msg}`,
      userCount: 0,
    };
  }
}

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (isInitPromise) return isInitPromise;

  isInitPromise = (async () => {
    try {
      const db = await Database.load('sqlite:dulzzi.db');
      await initTables(db);
      await initAdminUser(db);
      dbInstance = db;
      return db;
    } catch (err) {
      console.error('Error al inicializar la base de datos SQLite:', err);
      throw err;
    }
  })();

  return isInitPromise;
}

async function initTables(db: Database) {
  // 1. Usuarios
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL,
      branch TEXT NOT NULL,
      cash_register TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      last_login TEXT,
      avatar_color TEXT
    );
  `);

  // 2. Productos
  await db.execute(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      sku TEXT,
      barcode TEXT,
      category TEXT NOT NULL,
      cost REAL NOT NULL DEFAULT 0,
      price REAL NOT NULL DEFAULT 0,
      stock REAL NOT NULL DEFAULT 0,
      min_stock REAL NOT NULL DEFAULT 0,
      emoji TEXT,
      color TEXT
    );
  `);

  // 3. Turnos de caja (Arqueos)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS cash_shifts (
      id TEXT PRIMARY KEY,
      cash_register TEXT NOT NULL,
      branch TEXT NOT NULL,
      cashier TEXT NOT NULL,
      cashier_id TEXT NOT NULL,
      date TEXT NOT NULL,
      opening_time TEXT NOT NULL,
      closing_time TEXT,
      opening_amount REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL,
      counted_cash REAL,
      expected_cash REAL,
      difference REAL,
      counted_card REAL,
      expected_card REAL,
      card_difference REAL,
      card_reference TEXT,
      counted_qr REAL,
      expected_qr REAL,
      qr_difference REAL,
      qr_reference TEXT,
      notes TEXT,
      denomination_breakdown_json TEXT
    );
  `);

  // 4. Movimientos de caja
  await db.execute(`
    CREATE TABLE IF NOT EXISTS cash_movements (
      id TEXT PRIMARY KEY,
      shift_id TEXT NOT NULL,
      time TEXT NOT NULL,
      type TEXT NOT NULL,
      description TEXT NOT NULL,
      payment_method TEXT,
      amount REAL NOT NULL,
      user TEXT NOT NULL,
      FOREIGN KEY (shift_id) REFERENCES cash_shifts (id) ON DELETE CASCADE
    );
  `);

  // 5. Transacciones / Tickets de venta
  await db.execute(`
    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      ticket_number TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      cashier TEXT NOT NULL,
      items_json TEXT NOT NULL,
      subtotal REAL NOT NULL,
      discount REAL NOT NULL DEFAULT 0,
      total REAL NOT NULL,
      payment_method TEXT NOT NULL,
      cash_received REAL,
      change REAL,
      payment_reference TEXT,
      status TEXT NOT NULL DEFAULT 'Completado',
      shift_id TEXT,
      cancel_reason TEXT,
      cancelled_at TEXT,
      cancelled_by TEXT
    );
  `);

  // Asegurar columnas de cancelación y turno en caso de BD existente
  try { await db.execute('ALTER TABLE transactions ADD COLUMN shift_id TEXT;'); } catch (_) {}
  try { await db.execute('ALTER TABLE transactions ADD COLUMN cancel_reason TEXT;'); } catch (_) {}
  try { await db.execute('ALTER TABLE transactions ADD COLUMN cancelled_at TEXT;'); } catch (_) {}
  try { await db.execute('ALTER TABLE transactions ADD COLUMN cancelled_by TEXT;'); } catch (_) {}
  try { await db.execute("ALTER TABLE transactions ADD COLUMN sale_type TEXT DEFAULT 'standard';"); } catch (_) {}
  try { await db.execute('ALTER TABLE transactions ADD COLUMN external_job_ref TEXT;'); } catch (_) {}
  try { await db.execute('ALTER TABLE products ADD COLUMN is_service INTEGER NOT NULL DEFAULT 0;'); } catch (_) {}

  // 6. Configuración de Impresoras (Interceptor Spooler)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS printer_configs (
      id TEXT PRIMARY KEY,
      printer_name TEXT UNIQUE NOT NULL,
      is_enabled INTEGER NOT NULL DEFAULT 0,
      mode TEXT NOT NULL DEFAULT 'pending',
      price_bw_letter REAL NOT NULL DEFAULT 0.50,
      price_color_letter REAL NOT NULL DEFAULT 1.50,
      price_bw_legal REAL NOT NULL DEFAULT 0.70,
      price_color_legal REAL NOT NULL DEFAULT 2.00,
      price_bw_other REAL NOT NULL DEFAULT 1.00,
      price_color_other REAL NOT NULL DEFAULT 3.00,
      default_payment_method TEXT DEFAULT 'Efectivo',
      updated_at TEXT NOT NULL
    );
  `);

  // 7. Cola de Impresiones pendientes / capturadas
  await db.execute(`
    CREATE TABLE IF NOT EXISTS pending_print_jobs (
      id TEXT PRIMARY KEY,
      job_id INTEGER NOT NULL,
      printer_name TEXT NOT NULL,
      document_name TEXT NOT NULL,
      pages INTEGER NOT NULL,
      is_color INTEGER NOT NULL,
      paper_size TEXT NOT NULL,
      unit_price REAL NOT NULL,
      total_price REAL NOT NULL,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      transaction_id TEXT,
      shift_id TEXT
    );
  `);

  // 8. Configuración de la aplicación
  await db.execute(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // 7. Registro de Auditoría (abrir/cerrar caja, cancelar ventas, modificar stock)
  await db.execute(`
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      timestamp TEXT NOT NULL,
      user TEXT NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL,
      entity_type TEXT,
      entity_id TEXT
    );
  `);

  // 8. Entradas e Historial de Stock / Precios
  await db.execute(`
    CREATE TABLE IF NOT EXISTS stock_entries (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      product_name TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      quantity REAL NOT NULL,
      previous_stock REAL NOT NULL,
      new_stock REAL NOT NULL,
      previous_cost REAL NOT NULL,
      new_cost REAL NOT NULL,
      previous_price REAL NOT NULL,
      new_price REAL NOT NULL,
      note TEXT,
      user TEXT NOT NULL
    );
  `);

  // 9. Categorías Dinámicas
  await db.execute(`
    CREATE TABLE IF NOT EXISTS categories (
      name TEXT PRIMARY KEY,
      color TEXT
    );
  `);

  // Sembrar categorías por defecto si está vacía
  try {
    const catCount = await db.select<Record<string, unknown>[]>('SELECT count(*) as count FROM categories');
    const firstCat = catCount[0] || {};
    const count = Number(Object.values(firstCat)[0] ?? 0);
    if (count === 0) {
      const defaults = ['Chocolates', 'Gomitas', 'Caramelos', 'Paletas', 'Bebidas', 'A granel'];
      for (const cat of defaults) {
        await db.execute('INSERT OR IGNORE INTO categories (name) VALUES ($1)', [cat]);
      }
    }
  } catch (err) {
    console.warn('Error sembrando categorías:', err);
  }
}

async function initAdminUser(db: Database) {
  try {
    const rows = await db.select<Record<string, unknown>[]>('SELECT count(*) as count FROM users');
    const firstRow = rows[0] || {};
    const countVal = Object.values(firstRow)[0];
    const count = Number(countVal ?? 0);

    if (count === 0) {
      // Usuario administrador inicial para acceso al sistema
      await db.execute(
        `INSERT INTO users (id, name, username, password, role, branch, cash_register, active, last_login, avatar_color)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          'u_admin',
          'Administrador',
          'admin',
          'admin123',
          'Administrador',
          'Sucursal Cochabamba - Tiquipaya',
          'Todas',
          1,
          '',
          'from-brand-500 to-accent-600',
        ]
      );
    }

    // Normalizar sucursal única
    await db.execute("UPDATE users SET branch = 'Sucursal Cochabamba - Tiquipaya' WHERE branch != 'Sucursal Cochabamba - Tiquipaya'");
    await db.execute("UPDATE cash_shifts SET branch = 'Sucursal Cochabamba - Tiquipaya' WHERE branch != 'Sucursal Cochabamba - Tiquipaya'");
  } catch (err) {
    console.error('Error verificando/insertando usuario admin en SQLite:', err);
  }
}

/**
 * Elimina todos los registros operativos (ventas, cajas, movimientos, auditoría, entradas de stock e impresiones en cola)
 * preservando usuarios, productos, categorías y configuración de impresoras/pagos.
 */
export async function clearOperationalRecords(): Promise<void> {
  if (!isTauri()) return;
  const db = await getDb();
  await db.execute('DELETE FROM transactions');
  await db.execute('DELETE FROM cash_movements');
  await db.execute('DELETE FROM cash_shifts');
  await db.execute('DELETE FROM audit_logs');
  await db.execute('DELETE FROM stock_entries');
  await db.execute('DELETE FROM pending_print_jobs');
}
