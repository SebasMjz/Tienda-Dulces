import { useState, useEffect } from 'react';
import {
  Printer,
  X,
  ShoppingCart,
  CheckCircle2,
  Trash2,
  FileText,
  Palette,
  CreditCard,
  Banknote,
  QrCode,
  AlertCircle,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import type {
  PendingPrintJob,
  PaymentMethod,
  CashShift,
  Product,
  CartItem,
  Transaction,
  EnabledPayments,
} from '@/types';
import { printInterceptorService } from '@/services/printInterceptorService';
import { salesService } from '@/services/salesService';
import { productService } from '@/services/productService';
import { formatBs } from '@/utils/currency';

interface PendingPrintsModalProps {
  isOpen: boolean;
  onClose: () => void;
  shift?: CashShift | null;
  cashierName: string;
  isAdmin?: boolean;
  enabledPayments?: EnabledPayments;
  onAddToCart: (product: Product, quantity: number) => void;
  onSaleCompleted?: (transaction: Transaction) => void;
}

interface PaymentOption {
  id: PaymentMethod;
  label: string;
  icon: typeof Banknote;
  activeColor: string;
  badgeColor: string;
}

export function PendingPrintsModal({
  isOpen,
  onClose,
  shift,
  cashierName,
  isAdmin = false,
  enabledPayments,
  onAddToCart,
  onSaleCompleted,
}: PendingPrintsModalProps) {
  const [jobs, setJobs] = useState<PendingPrintJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [payingJob, setPayingJob] = useState<PendingPrintJob | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo');
  const [processingPay, setProcessingPay] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  // Determinar métodos de pago realmente habilitados en configuración
  const availableMethods: PaymentOption[] = [];
  if (!enabledPayments || enabledPayments.cash) {
    availableMethods.push({
      id: 'Efectivo',
      label: 'Efectivo',
      icon: Banknote,
      activeColor: 'bg-emerald-50 border-emerald-500 text-emerald-800 ring-2 ring-emerald-500/20 shadow-sm',
      badgeColor: 'text-emerald-600',
    });
  }
  if (!enabledPayments || enabledPayments.qr) {
    availableMethods.push({
      id: 'QR/Transferencia',
      label: 'QR / Banco',
      icon: QrCode,
      activeColor: 'bg-purple-50 border-purple-500 text-purple-800 ring-2 ring-purple-500/20 shadow-sm',
      badgeColor: 'text-purple-600',
    });
  }
  if (enabledPayments?.card) {
    availableMethods.push({
      id: 'Tarjeta',
      label: 'Tarjeta',
      icon: CreditCard,
      activeColor: 'bg-blue-50 border-blue-500 text-blue-800 ring-2 ring-blue-500/20 shadow-sm',
      badgeColor: 'text-blue-600',
    });
  }

  const loadPending = async () => {
    setLoading(true);
    try {
      const list = await printInterceptorService.getPendingJobs();
      setJobs(list);
    } catch (err) {
      console.error('Error cargando impresiones pendientes:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadPending();
      setPayingJob(null);
    }
  }, [isOpen]);

  // Asegurar que el método seleccionado sea válido según métodos habilitados
  const handleStartPayment = (job: PendingPrintJob) => {
    const defaultMethod = availableMethods[0]?.id || 'Efectivo';
    setPaymentMethod(defaultMethod);
    setPayingJob(job);
  };

  if (!isOpen) return null;

  const totalPendingAmount = jobs.reduce((acc, j) => acc + j.totalPrice, 0);

  const handleAddToCart = async (job: PendingPrintJob) => {
    const products = await productService.getAll();
    let product = products.find((p) => p.id === job.productId);
    if (!product) {
      product = {
        id: job.productId,
        name: job.productName,
        sku: job.productId,
        barcode: job.productId,
        category: 'Servicios',
        cost: 0.1,
        price: job.unitPrice,
        stock: 999999,
        minStock: 0,
        emoji: job.isColor ? '🎨' : '📄',
        color: '#64748b',
        isService: true,
      };
    }

    onAddToCart(product, job.pages);
    await printInterceptorService.discardJob(job.id); // Remover de pendientes porque pasa al carrito
    await loadPending();
    setActionMessage(`"${job.productName}" cargado al carrito de venta actual.`);
    setTimeout(() => setActionMessage(null), 3000);
  };

  // Solo el Administrador puede descartar / anular impresiones sin cobrar
  const handleDiscard = async (jobId: string) => {
    if (!isAdmin) {
      alert('Solo el Administrador tiene autorización para descartar o eliminar impresiones pendientes.');
      return;
    }
    if (!confirm('¿Estás seguro de descartar este trabajo de impresión? No se cobrará al cliente.')) {
      return;
    }
    await printInterceptorService.discardJob(jobId);
    await loadPending();
  };

  const handleConfirmDirectPayment = async () => {
    if (!payingJob) return;
    setProcessingPay(true);
    try {
      const now = new Date();
      const ticketNumber = `IMP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const transactionId = `tx_${Date.now()}`;

      const products = await productService.getAll();
      let product = products.find((p) => p.id === payingJob.productId);
      if (!product) {
        product = {
          id: payingJob.productId,
          name: payingJob.productName,
          sku: payingJob.productId,
          barcode: payingJob.productId,
          category: 'Servicios',
          cost: 0.1,
          price: payingJob.unitPrice,
          stock: 999999,
          minStock: 0,
          emoji: payingJob.isColor ? '🎨' : '📄',
          color: '#64748b',
          isService: true,
        };
      }

      const cartItem: CartItem = {
        product,
        quantity: payingJob.pages,
      };

      const transaction: Transaction = {
        id: transactionId,
        ticketNumber,
        date: now.toISOString().split('T')[0],
        time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        cashier: cashierName || shift?.cashier || 'Vendedor',
        items: [
          {
            name: `${payingJob.productName} (${payingJob.pages} pág${payingJob.pages > 1 ? 's' : ''}) - ${payingJob.documentName.slice(0, 30)}`,
            quantity: payingJob.pages,
            price: payingJob.unitPrice,
          },
        ],
        subtotal: payingJob.totalPrice,
        discount: 0,
        total: payingJob.totalPrice,
        paymentMethod,
        cashReceived: payingJob.totalPrice,
        change: 0,
        paymentReference: `Cobro en mostrador · Job #${payingJob.jobId}`,
        status: 'Completado',
        shiftId: shift?.id,
        saleType: 'print_manual',
        externalJobRef: `Job #${payingJob.jobId} · ${payingJob.documentName}`,
      };

      await salesService.processCheckout(transaction, [cartItem], shift?.id);
      await printInterceptorService.markJobBilled(payingJob.id, transactionId);

      setPayingJob(null);
      await loadPending();

      if (onSaleCompleted) {
        onSaleCompleted(transaction);
      }
    } catch (err) {
      console.error('Error cobrando impresión pendiente:', err);
    } finally {
      setProcessingPay(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-2xl overflow-hidden border border-slate-200 animate-scale-in flex flex-col max-h-[90vh]">
        {/* Encabezado */}
        <div className="px-6 py-5 border-b border-slate-100 flex items-center justify-between bg-gradient-to-r from-indigo-950 via-indigo-900 to-purple-900 text-white">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
              <Printer className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base tracking-wide">Cola de Impresiones por Cobrar</h3>
                {isAdmin ? (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-200 text-[10px] font-bold border border-emerald-400/30 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3" /> Control Admin
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-indigo-200 text-[10px] font-medium border border-white/10 flex items-center gap-1">
                    Modo Vendedor
                  </span>
                )}
              </div>
              <p className="text-xs text-indigo-200">
                {jobs.length} trabajo(s) en espera · Total acumulado: {formatBs(totalPendingAmount)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Notificación de acción rápida */}
        {actionMessage && (
          <div className="px-6 py-2.5 bg-emerald-50 border-b border-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            {actionMessage}
          </div>
        )}

        {/* Modal / Vista de cobro individual */}
        {payingJob ? (
          <div className="p-6 space-y-5 animate-fade-in">
            <div className="p-4 rounded-2xl bg-indigo-50/70 border border-indigo-100 space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-indigo-900 uppercase tracking-wider flex items-center gap-1.5">
                  <Printer className="w-3.5 h-3.5 text-indigo-600" />
                  Liquidando Impresión Directa
                </span>
                <span className="text-xs font-mono text-indigo-700 font-bold bg-white px-2 py-0.5 rounded-lg border border-indigo-100">
                  Job #{payingJob.jobId}
                </span>
              </div>
              <p className="font-bold text-slate-900 text-sm truncate">{payingJob.documentName}</p>
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 pt-2 border-t border-indigo-100/80">
                <span>Páginas: <strong>{payingJob.pages}</strong></span>
                <span>Modo: <strong>{payingJob.isColor ? 'Color' : 'B/N'}</strong></span>
                <span>Papel: <strong>{payingJob.paperSize}</strong></span>
                <span className="ml-auto text-base font-extrabold text-indigo-900 font-mono">
                  Total: {formatBs(payingJob.totalPrice)}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                ¿Qué tipo de cobro se realizó?
              </label>

              {availableMethods.length === 0 ? (
                <div className="p-4 rounded-xl bg-amber-50 text-amber-800 text-xs font-medium border border-amber-200">
                  No hay métodos de pago habilitados. Activa al menos uno en Configuración → Métodos de pago.
                </div>
              ) : (
                <div
                  className={`grid gap-3 ${
                    availableMethods.length === 1
                      ? 'grid-cols-1'
                      : availableMethods.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-3'
                  }`}
                >
                  {availableMethods.map((m) => {
                    const Icon = m.icon;
                    const isSelected = paymentMethod === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPaymentMethod(m.id)}
                        className={`p-3.5 rounded-2xl border text-center font-bold text-sm transition-all flex flex-col items-center gap-2 cursor-pointer ${
                          isSelected
                            ? m.activeColor
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className={`w-5 h-5 ${m.badgeColor}`} />
                        <span>{m.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setPayingJob(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-sm transition-colors cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={handleConfirmDirectPayment}
                disabled={processingPay || availableMethods.length === 0}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white font-bold text-sm shadow-md shadow-indigo-600/20 transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <CheckCircle2 className="w-4 h-4" />
                {processingPay ? 'Procesando venta...' : `Confirmar Cobro (${formatBs(payingJob.totalPrice)})`}
              </button>
            </div>
          </div>
        ) : (
          /* Lista de impresiones pendientes */
          <div className="flex-1 overflow-y-auto p-6 space-y-3.5">
            {jobs.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Printer className="w-12 h-12 text-slate-300 mx-auto" />
                <p className="font-bold text-slate-800 text-base">No hay impresiones pendientes de cobro</p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Cuando un cliente imprima desde cualquier programa externo a una impresora habilitada,
                  aparecerá automáticamente aquí para ser liquidada.
                </p>
              </div>
            ) : (
              jobs.map((job) => (
                <div
                  key={job.id}
                  className="bg-white rounded-2xl border border-slate-200 hover:border-indigo-300 transition-all p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 shadow-sm ${
                        job.isColor
                          ? 'bg-purple-100 text-purple-700 border border-purple-200'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}
                    >
                      {job.isColor ? <Palette className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm truncate">{job.productName}</span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full shrink-0 ${
                            job.isColor ? 'bg-purple-100 text-purple-700' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {job.isColor ? '🎨 Color' : '📄 B/N'}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono shrink-0">
                          {new Date(job.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 font-medium truncate max-w-xs sm:max-w-md mt-0.5">
                        {job.documentName}
                      </p>

                      <div className="flex items-center gap-2 text-[11px] text-slate-500 mt-1">
                        <span>{job.printerName}</span>
                        <span>·</span>
                        <span>
                          <strong>{job.pages}</strong> pág(s) a {formatBs(job.unitPrice)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                    <div className="text-right mr-2">
                      <div className="text-base font-extrabold text-slate-900 font-mono">
                        {formatBs(job.totalPrice)}
                      </div>
                      <div className="text-[10px] text-slate-400 font-medium">Por liquidar</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAddToCart(job)}
                      title="Agregar al ticket de venta actual"
                      className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ShoppingCart className="w-3.5 h-3.5 text-indigo-600" />
                      Al Carrito
                    </button>

                    <button
                      type="button"
                      onClick={() => handleStartPayment(job)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-700 hover:to-purple-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-indigo-600/20 transition-all cursor-pointer"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      Cobrar
                    </button>

                    {/* Botón de descartar: RESTRINGIDO ESTRICTAMENTE AL ADMINISTRADOR */}
                    {isAdmin ? (
                      <button
                        type="button"
                        onClick={() => handleDiscard(job.id)}
                        title="Descartar impresión (Acción exclusiva de Administrador)"
                        className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <div
                        title="Solo el Administrador puede anular o descartar impresiones para garantizar control contable."
                        className="p-2 rounded-xl text-slate-300 cursor-not-allowed opacity-50"
                      >
                        <ShieldAlert className="w-4 h-4" />
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        {/* Pie informativo */}
        {!payingJob && (
          <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
            <span className="flex items-center gap-1.5 text-amber-900 bg-amber-50 px-3 py-1.5 rounded-xl border border-amber-200/80 font-medium">
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <strong>Control contable:</strong> Toda hoja impresa debe ser cobrada. {isAdmin ? 'Como Admin puedes descartar hojas erróneas con el tacho.' : 'Solo el Administrador puede anular impresiones.'}
              </span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold transition-colors cursor-pointer self-end sm:self-auto"
            >
              Cerrar
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
