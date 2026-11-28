import { getDb, isTauri } from './db';
import { invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { PrinterConfig, PendingPrintJob, PrintJobPaperSize, Product, Transaction, CartItem } from '@/types';
import { productService } from './productService';
import { salesService } from './salesService';
import { shiftService } from './shiftService';
import { auditService } from './auditService';

let memoryConfigs: PrinterConfig[] = [];
let memoryPendingJobs: PendingPrintJob[] = [];
let jobListeners: ((result: {
  handled: boolean;
  mode?: 'direct' | 'pending';
  job?: PendingPrintJob;
  transaction?: Transaction;
}) => void)[] = [];

export interface CapturedJobPayload {
  jobId: number;
  printerName: string;
  documentName: string;
  pages: number;
  isColor: boolean;
  paperSize: string; // e.g. "Carta", "Letter", "Oficio", "Legal", "A4", etc.
}

export const printInterceptorService = {
  normalizePaperSize(rawSize: string): PrintJobPaperSize {
    const s = (rawSize || '').toLowerCase().trim();
    if (s.includes('letter') || s.includes('carta')) return 'Carta';
    if (s.includes('legal') || s.includes('oficio') || s.includes('folio')) return 'Oficio';
    if (s.includes('tabloid') || s.includes('doble') || s.includes('a3') || s.includes('ledger')) return 'Doble Carta';
    if (s.includes('a4')) return 'A4';
    return 'Otro';
  },

  async ensurePrintProducts(): Promise<void> {
    const existing = await productService.getAll();
    const existingIds = new Set(existing.map((p) => p.id));

    const standardServices: Product[] = [
      {
        id: 'SERV-IMP-BN-CARTA',
        name: 'Impresión B/N Carta',
        sku: 'IMP-BN-LTR',
        barcode: 'IMP-BN-LTR',
        category: 'Servicios',
        cost: 0.10,
        price: 0.50,
        stock: 999999,
        minStock: 0,
        emoji: '📄',
        color: '#64748b',
        isService: true,
      },
      {
        id: 'SERV-IMP-COL-CARTA',
        name: 'Impresión Color Carta',
        sku: 'IMP-COL-LTR',
        barcode: 'IMP-COL-LTR',
        category: 'Servicios',
        cost: 0.30,
        price: 1.50,
        stock: 999999,
        minStock: 0,
        emoji: '🎨',
        color: '#0284c7',
        isService: true,
      },
      {
        id: 'SERV-IMP-BN-OFICIO',
        name: 'Impresión B/N Oficio',
        sku: 'IMP-BN-LGL',
        barcode: 'IMP-BN-LGL',
        category: 'Servicios',
        cost: 0.15,
        price: 0.70,
        stock: 999999,
        minStock: 0,
        emoji: '📋',
        color: '#475569',
        isService: true,
      },
      {
        id: 'SERV-IMP-COL-OFICIO',
        name: 'Impresión Color Oficio',
        sku: 'IMP-COL-LGL',
        barcode: 'IMP-COL-LGL',
        category: 'Servicios',
        cost: 0.40,
        price: 2.00,
        stock: 999999,
        minStock: 0,
        emoji: '🌈',
        color: '#8b5cf6',
        isService: true,
      },
      {
        id: 'SERV-IMP-BN-OTRO',
        name: 'Impresión B/N Especial/A4',
        sku: 'IMP-BN-ESP',
        barcode: 'IMP-BN-ESP',
        category: 'Servicios',
        cost: 0.20,
        price: 1.00,
        stock: 999999,
        minStock: 0,
        emoji: '🖨️',
        color: '#334155',
        isService: true,
      },
      {
        id: 'SERV-IMP-COL-OTRO',
        name: 'Impresión Color Especial/A4',
        sku: 'IMP-COL-ESP',
        barcode: 'IMP-COL-ESP',
        category: 'Servicios',
        cost: 0.50,
        price: 3.00,
        stock: 999999,
        minStock: 0,
        emoji: '🖼️',
        color: '#ec4899',
        isService: true,
      },
    ];

    for (const prod of standardServices) {
      if (!existingIds.has(prod.id)) {
        await productService.save(prod);
      }
    }
  },

  resolveProductForJob(isColor: boolean, paperSize: PrintJobPaperSize): { id: string; name: string } {
    if (paperSize === 'Carta' || paperSize === 'A4') {
      return isColor
        ? { id: 'SERV-IMP-COL-CARTA', name: 'Impresión Color Carta' }
        : { id: 'SERV-IMP-BN-CARTA', name: 'Impresión B/N Carta' };
    }
    if (paperSize === 'Oficio') {
      return isColor
        ? { id: 'SERV-IMP-COL-OFICIO', name: 'Impresión Color Oficio' }
        : { id: 'SERV-IMP-BN-OFICIO', name: 'Impresión B/N Oficio' };
    }
    return isColor
      ? { id: 'SERV-IMP-COL-OTRO', name: 'Impresión Color Especial' }
      : { id: 'SERV-IMP-BN-OTRO', name: 'Impresión B/N Especial' };
  },

  calculatePrice(
    config: PrinterConfig,
    pages: number,
    isColor: boolean,
    paperSize: PrintJobPaperSize
  ): { unitPrice: number; totalPrice: number } {
    let unitPrice = 0.50;
    if (paperSize === 'Carta' || paperSize === 'A4') {
      unitPrice = isColor ? config.priceColorLetter : config.priceBwLetter;
    } else if (paperSize === 'Oficio') {
      unitPrice = isColor ? config.priceColorLegal : config.priceBwLegal;
    } else {
      unitPrice = isColor ? config.priceColorOther : config.priceBwOther;
    }
    const safePages = Math.max(1, pages);
    const totalPrice = Number((unitPrice * safePages).toFixed(2));
    return { unitPrice, totalPrice };
  },

  // --- CONFIGURACIONES ---
  async getConfigs(): Promise<PrinterConfig[]> {
    if (!isTauri()) {
      return [...memoryConfigs];
    }
    const db = await getDb();
    const rows = await db.select<{
      id: string;
      printer_name: string;
      is_enabled: number;
      mode: string;
      price_bw_letter: number;
      price_color_letter: number;
      price_bw_legal: number;
      price_color_legal: number;
      price_bw_other: number;
      price_color_other: number;
      default_payment_method: string | null;
      updated_at: string;
    }[]>('SELECT * FROM printer_configs ORDER BY printer_name ASC');

    return rows.map((r) => ({
      id: r.id,
      printerName: r.printer_name,
      isEnabled: Boolean(r.is_enabled),
      mode: (r.mode as 'direct' | 'pending') || 'pending',
      priceBwLetter: r.price_bw_letter,
      priceColorLetter: r.price_color_letter,
      priceBwLegal: r.price_bw_legal,
      priceColorLegal: r.price_color_legal,
      priceBwOther: r.price_bw_other,
      priceColorOther: r.price_color_other,
      defaultPaymentMethod: (r.default_payment_method as PrinterConfig['defaultPaymentMethod']) || 'Efectivo',
      updatedAt: r.updated_at,
    }));
  },

  async getConfigForPrinter(printerName: string): Promise<PrinterConfig | null> {
    const all = await this.getConfigs();
    const match = all.find((c) => c.printerName.toLowerCase() === printerName.toLowerCase());
    return match || null;
  },

  async saveConfig(config: PrinterConfig): Promise<void> {
    if (!isTauri()) {
      const idx = memoryConfigs.findIndex((c) => c.id === config.id || c.printerName === config.printerName);
      if (idx >= 0) memoryConfigs[idx] = config;
      else memoryConfigs.push(config);
      return;
    }

    const db = await getDb();
    await db.execute(
      `INSERT INTO printer_configs (
         id, printer_name, is_enabled, mode, price_bw_letter, price_color_letter,
         price_bw_legal, price_color_legal, price_bw_other, price_color_other,
         default_payment_method, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       ON CONFLICT(printer_name) DO UPDATE SET
         is_enabled = excluded.is_enabled,
         mode = excluded.mode,
         price_bw_letter = excluded.price_bw_letter,
         price_color_letter = excluded.price_color_letter,
         price_bw_legal = excluded.price_bw_legal,
         price_color_legal = excluded.price_color_legal,
         price_bw_other = excluded.price_bw_other,
         price_color_other = excluded.price_color_other,
         default_payment_method = excluded.default_payment_method,
         updated_at = excluded.updated_at`,
      [
        config.id,
        config.printerName,
        config.isEnabled ? 1 : 0,
        config.mode,
        config.priceBwLetter,
        config.priceColorLetter,
        config.priceBwLegal,
        config.priceColorLegal,
        config.priceBwOther,
        config.priceColorOther,
        config.defaultPaymentMethod,
        config.updatedAt,
      ]
    );
  },

  // --- COLA DE TRABAJOS PENDIENTES ---
  async getPendingJobs(): Promise<PendingPrintJob[]> {
    if (!isTauri()) {
      return memoryPendingJobs.filter((j) => j.status === 'pending');
    }
    const db = await getDb();
    const rows = await db.select<{
      id: string;
      job_id: number;
      printer_name: string;
      document_name: string;
      pages: number;
      is_color: number;
      paper_size: string;
      unit_price: number;
      total_price: number;
      product_id: string;
      product_name: string;
      timestamp: string;
      status: string;
      transaction_id: string | null;
      shift_id: string | null;
    }[]>("SELECT * FROM pending_print_jobs WHERE status = 'pending' ORDER BY timestamp DESC");

    return rows.map((r) => ({
      id: r.id,
      jobId: r.job_id,
      printerName: r.printer_name,
      documentName: r.document_name,
      pages: r.pages,
      isColor: Boolean(r.is_color),
      paperSize: r.paper_size as PrintJobPaperSize,
      unitPrice: r.unit_price,
      totalPrice: r.total_price,
      productId: r.product_id,
      productName: r.product_name,
      timestamp: r.timestamp,
      status: r.status as PendingPrintJob['status'],
      transactionId: r.transaction_id ?? undefined,
      shiftId: r.shift_id ?? undefined,
    }));
  },

  async getPendingCount(): Promise<number> {
    if (!isTauri()) {
      return memoryPendingJobs.filter((j) => j.status === 'pending').length;
    }
    const db = await getDb();
    const rows = await db.select<Record<string, unknown>[]>(
      "SELECT count(*) as count FROM pending_print_jobs WHERE status = 'pending'"
    );
    const firstRow = rows[0] || {};
    return Number(Object.values(firstRow)[0] ?? 0);
  },

  async markJobBilled(id: string, transactionId: string): Promise<void> {
    if (!isTauri()) {
      const idx = memoryPendingJobs.findIndex((j) => j.id === id);
      if (idx >= 0) {
        memoryPendingJobs[idx].status = 'billed';
        memoryPendingJobs[idx].transactionId = transactionId;
      }
      return;
    }
    const db = await getDb();
    await db.execute(
      "UPDATE pending_print_jobs SET status = 'billed', transaction_id = $1 WHERE id = $2",
      [transactionId, id]
    );
  },

  async voidJob(id: string, reason?: string, user?: string): Promise<void> {
    if (!isTauri()) {
      const idx = memoryPendingJobs.findIndex((j) => j.id === id);
      if (idx >= 0) {
        memoryPendingJobs[idx].status = 'anulada';
        memoryPendingJobs[idx].voidReason = reason;
        memoryPendingJobs[idx].voidedAt = new Date().toISOString();
        memoryPendingJobs[idx].voidedBy = user;
      }
    } else {
      const db = await getDb();
      await db.execute("UPDATE pending_print_jobs SET status = 'anulada' WHERE id = $1", [id]);
    }

    try {
      await auditService.log(
        'IMPRESION_ANULADA',
        `Impresión #${id} anulada por ${user || 'Cajero/Vendedor'}. Motivo: ${reason || 'Anulación por parte del vendedor'}`,
        user || 'Cajero/Vendedor',
        'print_job',
        id
      );
    } catch {
      // ignore
    }

    this.notifyListeners({ handled: true, mode: 'pending' });
  },

  async discardJob(id: string, reason?: string, user?: string): Promise<void> {
    // Los vendedores no descartan impresiones: se marcan como anuladas para auditoría
    await this.voidJob(id, reason || 'Anulada por el usuario', user);
  },

  async discardAllPending(): Promise<void> {
    // Si se requiere limpiar la cola acumulada, se marcan como anuladas en vez de eliminarlas
    if (!isTauri()) {
      memoryPendingJobs.forEach((j) => {
        if (j.status === 'pending') j.status = 'anulada';
      });
      return;
    }
    const db = await getDb();
    await db.execute("UPDATE pending_print_jobs SET status = 'anulada' WHERE status = 'pending'");
  },

  subscribe(listener: (result: {
    handled: boolean;
    mode?: 'direct' | 'pending';
    job?: PendingPrintJob;
    transaction?: Transaction;
  }) => void): () => void {
    jobListeners.push(listener);
    return () => {
      jobListeners = jobListeners.filter((l) => l !== listener);
    };
  },

  notifyListeners(result: {
    handled: boolean;
    mode?: 'direct' | 'pending';
    job?: PendingPrintJob;
    transaction?: Transaction;
  }) {
    for (const listener of [...jobListeners]) {
      try {
        listener(result);
      } catch (err) {
        console.error('Error notificando escuchador de impresión:', err);
      }
    }
  },

  // --- PROCESAR TRABAJO CAPTURADO ---
  async handleCapturedJob(payload: CapturedJobPayload, forceSimulate: boolean = false): Promise<{
    handled: boolean;
    mode?: 'direct' | 'pending';
    job?: PendingPrintJob;
    transaction?: Transaction;
  }> {
    let config = await this.getConfigForPrinter(payload.printerName);
    if (!config) {
      if (forceSimulate) {
        config = {
          id: 'sim_default',
          printerName: payload.printerName,
          isEnabled: true,
          mode: 'pending',
          priceBwLetter: 0.50,
          priceColorLetter: 1.50,
          priceBwLegal: 0.70,
          priceColorLegal: 2.00,
          priceBwOther: 1.00,
          priceColorOther: 3.00,
          defaultPaymentMethod: 'Efectivo',
          updatedAt: new Date().toISOString(),
        };
      } else {
        return { handled: false };
      }
    } else if (!config.isEnabled && !forceSimulate) {
      return { handled: false };
    }

    await this.ensurePrintProducts();

    const paperSize = this.normalizePaperSize(payload.paperSize);
    const { unitPrice, totalPrice } = this.calculatePrice(config, payload.pages, payload.isColor, paperSize);
    const productInfo = this.resolveProductForJob(payload.isColor, paperSize);

    const currentShift = await shiftService.getCurrentShift();
    const timestamp = new Date().toISOString();
    const pendingJobId = `job_${Date.now()}_${payload.jobId}`;

    const effectiveMode = forceSimulate ? 'pending' : (config.mode || 'pending');

    const newJob: PendingPrintJob = {
      id: pendingJobId,
      jobId: payload.jobId,
      printerName: payload.printerName,
      documentName: payload.documentName || 'Documento sin título',
      pages: Math.max(1, payload.pages),
      isColor: payload.isColor,
      paperSize,
      unitPrice,
      totalPrice,
      productId: productInfo.id,
      productName: productInfo.name,
      timestamp,
      status: effectiveMode === 'direct' ? 'billed' : 'pending',
      shiftId: currentShift?.id,
    };

    if (effectiveMode === 'direct') {
      // Crear transacción automática
      const now = new Date();
      const ticketNumber = `IMP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const transactionId = `tx_${Date.now()}`;

      newJob.transactionId = transactionId;

      const product = (await productService.getAll()).find((p) => p.id === productInfo.id) || {
        id: productInfo.id,
        name: productInfo.name,
        sku: productInfo.id,
        barcode: productInfo.id,
        category: 'Servicios',
        cost: 0.1,
        price: unitPrice,
        stock: 999999,
        minStock: 0,
        emoji: payload.isColor ? '🎨' : '📄',
        color: '#64748b',
        isService: true,
      };

      const cartItem: CartItem = {
        product,
        quantity: newJob.pages,
      };

      const transaction: Transaction = {
        id: transactionId,
        ticketNumber,
        date: now.toISOString().split('T')[0],
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        cashier: currentShift?.cashier || 'Sistema Automático',
        items: [
          {
            name: `${productInfo.name} (${newJob.pages} pág${newJob.pages > 1 ? 's' : ''}) - ${newJob.documentName.slice(0, 30)}`,
            quantity: newJob.pages,
            price: unitPrice,
          },
        ],
        subtotal: totalPrice,
        discount: 0,
        total: totalPrice,
        paymentMethod: config.defaultPaymentMethod || 'Efectivo',
        cashReceived: totalPrice,
        change: 0,
        paymentReference: `Job #${payload.jobId} · ${payload.printerName}`,
        status: 'Completado',
        shiftId: currentShift?.id,
        saleType: 'print_auto',
        externalJobRef: `Job #${payload.jobId} · ${payload.documentName}`,
      };

      // Guardar venta
      await salesService.processCheckout(transaction, [cartItem], currentShift?.id);

      // Persistir el registro en pending_print_jobs como 'billed'
      if (!isTauri()) {
        memoryPendingJobs.unshift(newJob);
      } else {
        const db = await getDb();
        await db.execute(
          `INSERT INTO pending_print_jobs (
             id, job_id, printer_name, document_name, pages, is_color, paper_size,
             unit_price, total_price, product_id, product_name, timestamp, status, transaction_id, shift_id
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            newJob.id,
            newJob.jobId,
            newJob.printerName,
            newJob.documentName,
            newJob.pages,
            newJob.isColor ? 1 : 0,
            newJob.paperSize,
            newJob.unitPrice,
            newJob.totalPrice,
            newJob.productId,
            newJob.productName,
            newJob.timestamp,
            newJob.status,
            transactionId,
            currentShift?.id ?? null,
          ]
        );
      }

      const result = { handled: true as const, mode: 'direct' as const, job: newJob, transaction };
      this.notifyListeners(result);
      return result;
    } else {
      // Modo pendiente
      if (!isTauri()) {
        memoryPendingJobs.unshift(newJob);
      } else {
        const db = await getDb();
        await db.execute(
          `INSERT INTO pending_print_jobs (
             id, job_id, printer_name, document_name, pages, is_color, paper_size,
             unit_price, total_price, product_id, product_name, timestamp, status, transaction_id, shift_id
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            newJob.id,
            newJob.jobId,
            newJob.printerName,
            newJob.documentName,
            newJob.pages,
            newJob.isColor ? 1 : 0,
            newJob.paperSize,
            newJob.unitPrice,
            newJob.totalPrice,
            newJob.productId,
            newJob.productName,
            newJob.timestamp,
            newJob.status,
            null,
            currentShift?.id ?? null,
          ]
        );
      }

      const result = { handled: true as const, mode: 'pending' as const, job: newJob };
      this.notifyListeners(result);
      return result;
    }
  },

  // --- TAURI INTEGRATION ---
  async getSystemPrinters(): Promise<{ name: string; is_default: boolean; is_online: boolean }[]> {
    if (!isTauri()) {
      return [
        { name: 'Impresora Virtual Mostrador', is_default: true, is_online: true },
        { name: 'Impresora Color Epson L3150', is_default: false, is_online: true },
      ];
    }
    try {
      return await invoke<{ name: string; is_default: boolean; is_online: boolean }[]>('get_system_printers');
    } catch (err) {
      console.error('Error obteniendo impresoras del sistema:', err);
      return [];
    }
  },

  async syncMonitoredPrinters(): Promise<void> {
    const configs = await this.getConfigs();
    const activePrinters = configs.filter((c) => c.isEnabled).map((c) => c.printerName);
    if (isTauri()) {
      try {
        await invoke('update_monitored_printers', { printers: activePrinters });
      } catch (err) {
        console.error('Error sincronizando impresoras monitoreadas:', err);
      }
    }
  },

  async initListener(
    onJobHandled: (result: {
      handled: boolean;
      mode?: 'direct' | 'pending';
      job?: PendingPrintJob;
      transaction?: Transaction;
    }) => void
  ): Promise<UnlistenFn | (() => void)> {
    // Sincronizar impresoras activas al arrancar
    await this.syncMonitoredPrinters();

    const unsubscribe = this.subscribe(onJobHandled);

    let tauriUnlisten: UnlistenFn | undefined;
    if (isTauri()) {
      try {
        tauriUnlisten = await listen<{
          job_id: number;
          printer_name: string;
          document_name: string;
          pages: number;
          is_color: boolean;
          paper_size: string;
        }>('print-job-captured', async (event) => {
          const payload = event.payload;
          await this.handleCapturedJob({
            jobId: payload.job_id,
            printerName: payload.printer_name,
            documentName: payload.document_name,
            pages: payload.pages,
            isColor: payload.is_color,
            paperSize: payload.paper_size,
          });
        });
      } catch (err) {
        console.error('Error registrando escuchador de impresiones:', err);
      }
    }

    return () => {
      unsubscribe();
      if (tauriUnlisten) tauriUnlisten();
    };
  },
};
