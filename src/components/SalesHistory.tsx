import { useState, useMemo } from 'react';
import {
  Search,
  X,
  Receipt,
  Calendar,
  Filter,
  TrendingUp,
  CircleDot,
  Printer,
  Ban,
  AlertTriangle,
  Lock,
  LockOpen,
  Eye,
  CheckCircle2,
  Clock,
  UserCheck,
} from 'lucide-react';
import type { Transaction, User, CashShift } from '@/types';
import { formatBs } from '@/utils/currency';
import { DEFAULT_STORE_INFO } from '@/constants';
import { printService } from '@/services/printService';

interface SalesHistoryProps {
  transactions: Transaction[];
  onCancelSale?: (transactionId: string, reason: string) => void;
  currentUser?: User;
  shift?: CashShift | null;
}

const STATUS_BADGE: Record<string, string> = {
  Completado: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Anulado: 'bg-rose-50 text-rose-700 border-rose-200',
  Cancelada: 'bg-rose-50 text-rose-700 border-rose-200',
};

const PAYMENT_ICON_COLOR: Record<string, string> = {
  Efectivo: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Tarjeta: 'bg-sky-50 text-sky-700 border-sky-200',
  'QR/Transferencia': 'bg-pink-50 text-pink-700 border-pink-200',
};

export function SalesHistory({ transactions, onCancelSale, currentUser, shift }: SalesHistoryProps) {
  const [activeTab, setActiveTab] = useState<'current_shift' | 'closed_shifts'>('current_shift');
  const [search, setSearch] = useState('');
  const [filterStatus, setFilterStatus] = useState('Todos');
  const [selected, setSelected] = useState<Transaction | null>(null);
  const [cancellingTx, setCancellingTx] = useState<Transaction | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);

  const isShiftOpen = shift?.status === 'Abierta';
  const currentShiftId = shift?.id;

  // Filtrado por turno actual vs turnos cerrados
  const tabTransactions = useMemo(() => {
    if (activeTab === 'current_shift') {
      if (!isShiftOpen || !currentShiftId) return [];
      return transactions.filter((t) => t.shiftId === currentShiftId);
    } else {
      // Turnos anteriores / cerrados
      return transactions.filter((t) => t.shiftId !== currentShiftId);
    }
  }, [transactions, activeTab, isShiftOpen, currentShiftId]);

  const filtered = useMemo(() => {
    return tabTransactions.filter((t) => {
      const matchesSearch =
        t.ticketNumber.toLowerCase().includes(search.toLowerCase()) ||
        t.cashier.toLowerCase().includes(search.toLowerCase()) ||
        t.items.some((item) => item.name.toLowerCase().includes(search.toLowerCase()));
      const matchesStatus = filterStatus === 'Todos' || t.status === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [tabTransactions, search, filterStatus]);

  const totalRevenue = useMemo(() => {
    return tabTransactions
      .filter((t) => t.status === 'Completado')
      .reduce((s, t) => s + t.total, 0);
  }, [tabTransactions]);

  const completedCount = tabTransactions.filter((t) => t.status === 'Completado').length;
  const cancelledCount = tabTransactions.filter((t) => t.status === 'Cancelada' || t.status === 'Anulado').length;

  const handleConfirmCancel = async () => {
    if (!cancellingTx || !cancelReason.trim() || !onCancelSale) return;
    setIsSubmittingCancel(true);
    try {
      await onCancelSale(cancellingTx.id, cancelReason.trim());
      setCancellingTx(null);
      setCancelReason('');
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      {/* Tab Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-rose-100 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Historial y Control de Ventas</h2>
          <p className="text-xs text-slate-400">
            {activeTab === 'current_shift'
              ? 'Ventas de la caja abierta actual · Posibilidad de cancelación con auditoría'
              : 'Ventas de turnos cerrados · Bloqueadas permanentemente por arqueo de caja'}
          </p>
        </div>

        <div className="flex bg-rose-50/70 p-1.5 rounded-2xl border border-rose-100">
          <button
            onClick={() => setActiveTab('current_shift')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'current_shift'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <LockOpen className="w-3.5 h-3.5 text-emerald-500" />
            Turno actual ({isShiftOpen ? 'Caja abierta' : 'Sin turno'})
          </button>
          <button
            onClick={() => setActiveTab('closed_shifts')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'closed_shifts'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="w-3.5 h-3.5 text-slate-400" />
            Turnos cerrados (Histórico bloqueado)
          </button>
        </div>
      </div>

      {/* Warning when viewing current shift and register is closed */}
      {activeTab === 'current_shift' && !isShiftOpen && (
        <div className="flex items-center gap-3 px-5 py-4 rounded-3xl bg-amber-50/80 border border-amber-200 text-amber-800">
          <Lock className="w-5 h-5 text-amber-600 shrink-0" />
          <div className="text-xs">
            <p className="font-bold">No hay un turno de caja abierto en este momento</p>
            <p className="text-amber-700 mt-0.5">
              Para cobrar ventas o anular operaciones, debes abrir la caja en el módulo de <b>Arqueo de caja</b>. Las ventas de turnos anteriores están blindadas.
            </p>
          </div>
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MiniStat icon={Receipt} label="Tickets en esta vista" value={String(tabTransactions.length)} color="bg-rose-50 text-brand-600" />
        <MiniStat icon={TrendingUp} label="Ventas completadas" value={String(completedCount)} color="bg-emerald-50 text-emerald-600" />
        <MiniStat icon={CircleDot} label="Ventas canceladas" value={String(cancelledCount)} color="bg-amber-50 text-amber-600" />
        <MiniStat icon={TrendingUp} label="Total recaudado (Bs)" value={formatBs(totalRevenue)} color="bg-pink-50 text-pink-600" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border border-rose-100 focus-within:ring-2 focus-within:ring-rose-200 shadow-sm">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por ticket, dulce o cajero..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm text-slate-700 outline-none"
          />
        </div>

        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-4 py-2.5 rounded-2xl bg-white border border-rose-100 text-sm text-slate-700 outline-none cursor-pointer shadow-sm font-medium"
        >
          <option value="Todos">Todos los estados</option>
          <option value="Completado">Solo Completadas</option>
          <option value="Cancelada">Solo Canceladas</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-rose-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-rose-50/40 border-b border-rose-100 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-5 py-3.5">Ticket</th>
                <th className="px-5 py-3.5">Fecha y Hora</th>
                <th className="px-5 py-3.5">Cajero</th>
                <th className="px-5 py-3.5">Método de Pago</th>
                <th className="px-5 py-3.5 text-right">Artículos</th>
                <th className="px-5 py-3.5 text-right">Total</th>
                <th className="px-5 py-3.5 text-center">Estado</th>
                <th className="px-5 py-3.5 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-50">
              {filtered.map((t) => {
                const isCurrentShiftSale = activeTab === 'current_shift' && isShiftOpen;
                const isPrintSale = t.saleType === 'print_auto' || t.saleType === 'print_manual';
                return (
                  <tr
                    key={t.id}
                    className={`transition-colors ${
                      isPrintSale ? 'bg-indigo-50/30 hover:bg-indigo-50/60' : 'hover:bg-rose-50/20'
                    }`}
                  >
                    <td className="px-5 py-3.5 font-bold text-slate-800">
                      <div className="flex items-center gap-2">
                        <span>{t.ticketNumber}</span>
                        {isPrintSale && (
                          <span
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-100 text-indigo-700 border border-indigo-200"
                            title={t.externalJobRef || 'Trabajo de impresión externo'}
                          >
                            <Printer className="w-2.5 h-2.5" />
                            Impresión
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500 whitespace-nowrap">
                      {t.date} · {t.time}
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold text-slate-700">
                      {t.cashier}
                    </td>
                    <td className="px-5 py-3.5">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${PAYMENT_ICON_COLOR[t.paymentMethod] || 'bg-slate-100'}`}>
                        {t.paymentMethod}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs text-slate-600 font-medium">
                      {t.items.reduce((s, it) => s + it.quantity, 0)} u.
                    </td>
                    <td className="px-5 py-3.5 text-right font-bold text-slate-800">
                      {formatBs(t.total)}
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full border ${STATUS_BADGE[t.status] || 'bg-slate-100'}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {t.status === 'Completado' && (
                          <button
                            onClick={() => printService.printReceipt(t)}
                            className="px-2.5 py-1 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold flex items-center gap-1 transition-all shadow-sm cursor-pointer"
                            title="Imprimir ticket térmico"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            Imprimir
                          </button>
                        )}

                        <button
                          onClick={() => setSelected(t)}
                          className="px-2.5 py-1 rounded-xl bg-slate-100 hover:bg-rose-50 hover:text-brand-600 text-slate-600 text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                          title="Ver detalle del ticket"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          Detalle
                        </button>

                        {/* Botón de Cancelación: Solo permitido para ventas completadas del turno ACTIVO */}
                        {isCurrentShiftSale && t.status === 'Completado' ? (
                          <button
                            onClick={() => {
                              setCancellingTx(t);
                              setCancelReason('');
                            }}
                            className="px-2.5 py-1 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold flex items-center gap-1 transition-colors"
                            title="Cancelar venta (revierte stock con auditoría)"
                          >
                            <Ban className="w-3.5 h-3.5 text-rose-500" />
                            Cancelar
                          </button>
                        ) : activeTab === 'closed_shifts' ? (
                          <span
                            className="px-2 py-0.5 rounded-xl bg-slate-100 text-slate-400 text-[11px] font-medium flex items-center gap-1"
                            title="Venta de turno cerrado: Arqueo inmutable"
                          >
                            <Lock className="w-3 h-3" />
                            Bloqueado
                          </span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <div className="text-center py-12 text-slate-400 text-sm">
            {activeTab === 'current_shift'
              ? 'No hay ventas registradas en el turno activo.'
              : 'No hay ventas en el historial de turnos cerrados que coincidan con la búsqueda.'}
          </div>
        )}
      </div>

      {/* Full Transaction Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setSelected(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-md w-full animate-scale-in max-h-[90vh] overflow-y-auto border border-rose-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-rose-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div>
                <h3 className="text-base font-bold text-slate-800">Ticket {selected.ticketNumber}</h3>
                <p className="text-xs text-slate-400">{selected.date} · {selected.time}</p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="w-8 h-8 rounded-xl hover:bg-rose-50 flex items-center justify-center text-slate-400"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {/* Status and shift tag */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-rose-50/30 border border-rose-100">
                <div className="text-xs">
                  <span className="text-slate-400 block">Atendido por:</span>
                  <span className="font-bold text-slate-800">{selected.cashier}</span>
                </div>
                <span className={`text-xs font-bold px-3 py-1 rounded-full border ${STATUS_BADGE[selected.status]}`}>
                  {selected.status}
                </span>
              </div>

              {/* Cancel reason alert if cancelled */}
              {selected.status === 'Cancelada' && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 space-y-1 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                    Venta cancelada el {selected.cancelledAt || selected.date}
                  </div>
                  <p className="text-rose-700">Por: <b>{selected.cancelledBy || 'Administrador'}</b></p>
                  <p className="text-rose-700">Motivo: <i>"{selected.cancelReason || 'Sin motivo especificado'}"</i></p>
                  <p className="text-[11px] text-emerald-700 font-semibold pt-1">
                    ✓ El stock de los productos fue restablecido al inventario.
                  </p>
                </div>
              )}

              {/* External print job info if applicable */}
              {(selected.saleType === 'print_auto' || selected.saleType === 'print_manual') && (
                <div className="p-3.5 rounded-2xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Printer className="w-4 h-4 text-indigo-600" />
                    <span>
                      Servicio de Impresión Externa (
                      {selected.saleType === 'print_auto' ? 'Captura Directa' : 'Liquidación en Mostrador'})
                    </span>
                  </div>
                  {selected.externalJobRef && (
                    <p className="text-indigo-700 text-[11px] font-mono">
                      Ref Spooler: <b>{selected.externalJobRef}</b>
                    </p>
                  )}
                </div>
              )}

              {/* Items List */}
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">Dulces y Productos</p>
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
                  {selected.items.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between p-3 text-xs">
                      <div>
                        <p className="font-bold text-slate-800">{it.name}</p>
                        <p className="text-slate-400">{it.quantity} × {formatBs(it.price)}</p>
                      </div>
                      <span className="font-bold text-slate-800">{formatBs(it.quantity * it.price)}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="space-y-1.5 text-xs pt-2">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal:</span>
                  <span>{formatBs(selected.subtotal)}</span>
                </div>
                {selected.discount > 0 && (
                  <div className="flex justify-between text-brand-600 font-semibold">
                    <span>Descuento:</span>
                    <span>- {formatBs(selected.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-bold text-slate-800 pt-1 border-t border-slate-100">
                  <span>TOTAL:</span>
                  <span className="text-base text-brand-600">{formatBs(selected.total)}</span>
                </div>
              </div>

              {/* Payment Info */}
              <div className="p-3 rounded-2xl bg-slate-50 text-xs space-y-1 text-slate-600">
                <div className="flex justify-between">
                  <span>Método de cobro:</span>
                  <span className="font-bold text-slate-800">{selected.paymentMethod}</span>
                </div>
                {selected.cashReceived !== undefined && (
                  <>
                    <div className="flex justify-between">
                      <span>Efectivo recibido:</span>
                      <span>{formatBs(selected.cashReceived)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-700">
                      <span>Cambio devuelto:</span>
                      <span>{formatBs(selected.change ?? 0)}</span>
                    </div>
                  </>
                )}
                {selected.paymentReference && (
                  <div className="flex justify-between">
                    <span>Referencia:</span>
                    <span className="font-mono text-slate-800">{selected.paymentReference}</span>
                  </div>
                )}
              </div>
            </div>

            <div className="px-6 py-4 border-t border-rose-100 flex gap-2">
              <button
                onClick={() => printService.printReceipt(selected)}
                className="flex-1 py-2.5 rounded-2xl bg-slate-800 text-white font-bold text-xs hover:bg-slate-900 transition-colors flex items-center justify-center gap-1.5"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimir ticket
              </button>
              <button
                onClick={() => setSelected(null)}
                className="py-2.5 px-4 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-xs hover:bg-slate-200"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cancel Sale Modal with Mandatory Reason */}
      {cancellingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fade-in"
          onClick={() => setCancellingTx(null)}
        >
          <div
            className="bg-white rounded-3xl shadow-2xl max-w-sm w-full animate-scale-in border border-rose-100 p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
              <Ban className="w-6 h-6" />
            </div>

            <div className="text-center">
              <h3 className="text-base font-bold text-slate-800">Cancelar Venta #{cancellingTx.ticketNumber}</h3>
              <p className="text-xs text-slate-500 mt-1">
                Total: <b>{formatBs(cancellingTx.total)}</b> · {cancellingTx.items.length} productos
              </p>
            </div>

            <div className="p-3 rounded-2xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-800">
              Esta acción revertirá automáticamente las unidades al inventario y registrará una salida de efectivo en la caja actual.
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Motivo de cancelación (Obligatorio para auditoría)
              </label>
              <textarea
                required
                autoFocus
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ej: Cliente desistió de la compra / Error al tipear producto..."
                className="w-full p-3 rounded-2xl bg-rose-50/30 border border-rose-100 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-brand-200 resize-none"
              />
            </div>

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCancellingTx(null)}
                className="flex-1 py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-xs hover:bg-slate-200"
              >
                Volver
              </button>
              <button
                type="button"
                disabled={!cancelReason.trim() || isSubmittingCancel}
                onClick={handleConfirmCancel}
                className="flex-1 py-2.5 rounded-2xl bg-rose-600 text-white font-bold text-xs shadow hover:bg-rose-700 disabled:opacity-40"
              >
                {isSubmittingCancel ? 'Cancelando...' : 'Confirmar Cancelación'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniStat({ icon: Icon, label, value, color }: { icon: typeof Receipt; label: string; value: string; color: string }) {
  return (
    <div className="bg-white rounded-3xl border border-rose-100 p-4 flex items-center gap-3.5 shadow-sm">
      <div className={`w-11 h-11 rounded-2xl ${color} flex items-center justify-center shrink-0`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-xs text-slate-400 font-medium">{label}</p>
        <p className="text-xl font-bold text-slate-800">{value}</p>
      </div>
    </div>
  );
}
