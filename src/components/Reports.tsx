import { useMemo, useState, useEffect } from 'react';
import {
  DollarSign,
  Receipt,
  ShoppingCart,
  AlertTriangle,
  TrendingUp,
  Banknote,
  Coins,
  ShieldCheck,
  Search,
  RefreshCw,
  Clock,
  Calendar,
  Lock,
  LockOpen,
  Ban,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Eye,
  CheckCircle2,
  Sparkles,
  CreditCard,
  QrCode,
  Tag,
  PackageMinus,
  Printer,
  FileText,
  Palette,
} from 'lucide-react';
import type { Product, Transaction, AuditLog, CashShift, User } from '@/types';
import { formatBs } from '@/utils/currency';
import { auditService } from '@/services/auditService';

interface ReportsProps {
  products: Product[];
  transactions: Transaction[];
  shifts?: CashShift[];
  currentShift?: CashShift | null;
  currentUser?: User;
}

export function Reports({
  products,
  transactions,
  shifts = [],
  currentShift = null,
  currentUser,
}: ReportsProps) {
  // Pestañas: 'metrics' (Métricas de Ventas - 1ª Pantalla por defecto), 'box_profit' (Ganancia por Caja), 'admin_control' (Control & Alertas Admin), 'audit' (Auditoría)
  const [activeTab, setActiveTab] = useState<'metrics' | 'box_profit' | 'admin_control' | 'audit'>('metrics');

  // Estado para expandir desglose de productos de una caja específica
  const [expandedShiftId, setExpandedShiftId] = useState<string | null>(null);

  // Estados de paginación
  const [boxProfitPage, setBoxProfitPage] = useState(1);
  const BOXES_PER_PAGE = 4;

  const [cancelledTxPage, setCancelledTxPage] = useState(1);
  const CANCELLED_PER_PAGE = 8;

  const [auditPage, setAuditPage] = useState(1);
  const AUDIT_PER_PAGE = 12;

  // Estados de auditoría
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditFilterModule, setAuditFilterModule] = useState('Todos');
  const [auditSearch, setAuditSearch] = useState('');
  const [loadingAudit, setLoadingAudit] = useState(false);

  const isAdmin = currentUser?.role === 'Administrador';

  const loadAuditLogs = async () => {
    setLoadingAudit(true);
    try {
      const logs = await auditService.getAll();
      setAuditLogs(logs);
    } catch (e) {
      console.error('Error cargando auditoría:', e);
    } finally {
      setLoadingAudit(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'audit' || activeTab === 'admin_control') {
      loadAuditLogs();
    }
  }, [activeTab, shifts.length, currentShift?.id]);

  // Lista unificada de todos los turnos de caja (actual si existe + cerrados)
  const allShifts = useMemo(() => {
    const list: CashShift[] = [];
    if (currentShift) {
      list.push(currentShift);
    }
    for (const s of shifts) {
      if (!currentShift || s.id !== currentShift.id) {
        list.push(s);
      }
    }
    return list;
  }, [currentShift, shifts]);

  // Mapa de productos por nombre normalizado para lookup rápido de costo y datos
  const productCostMap = useMemo(() => {
    const map = new Map<string, { cost: number; price: number; emoji: string }>();
    for (const p of products) {
      map.set(p.name.trim().toLowerCase(), { cost: p.cost, price: p.price, emoji: p.emoji });
    }
    return map;
  }, [products]);

  // ─────────────────────────────────────────────────────────────────────────────
  // CÁLCULO DE GANANCIA LÍQUIDA POR CAJA
  // ─────────────────────────────────────────────────────────────────────────────
  const shiftProfitReports = useMemo(() => {
    return allShifts.map((s) => {
      const shiftTx = transactions.filter((t) => t.shiftId === s.id && t.status === 'Completado');
      const cancelledTx = transactions.filter(
        (t) => t.shiftId === s.id && (t.status === 'Cancelada' || t.status === 'Anulado')
      );

      let totalRevenue = 0;
      let totalCandyCost = 0;

      // Desglose producto a producto vendido en esta caja
      const itemsMap = new Map<
        string,
        {
          name: string;
          emoji: string;
          quantity: number;
          unitPrice: number;
          unitCost: number;
          totalRevenue: number;
          totalCost: number;
          profit: number;
        }
      >();

      for (const t of shiftTx) {
        totalRevenue += t.total;
        for (const item of t.items) {
          const key = item.name.trim().toLowerCase();
          const prodInfo = productCostMap.get(key);
          const unitCost = prodInfo?.cost ?? 0;
          const emoji = prodInfo?.emoji ?? '🍬';

          const itemRev = item.price * item.quantity;
          const itemCost = unitCost * item.quantity;
          const itemProfit = itemRev - itemCost;

          totalCandyCost += itemCost;

          const existing = itemsMap.get(key) || {
            name: item.name,
            emoji,
            quantity: 0,
            unitPrice: item.price,
            unitCost,
            totalRevenue: 0,
            totalCost: 0,
            profit: 0,
          };

          existing.quantity += item.quantity;
          existing.totalRevenue += itemRev;
          existing.totalCost += itemCost;
          existing.profit += itemProfit;
          itemsMap.set(key, existing);
        }
      }

      // Gastos manuales en efectivo registrados durante ese turno
      const cashExpenses = (s.movements || [])
        .filter((m) => m.type === 'Gasto' && m.movementKind !== 'producto')
        .reduce((sum, m) => sum + Math.abs(m.amount), 0);

      // Retiros de productos (merma, consumo, degustación) registrados en este turno
      const productWithdrawals = (s.movements || []).filter(
        (m) => m.movementKind === 'producto' || (m.type === 'Gasto' && Boolean(m.productName))
      );
      const productWithdrawalsCost = productWithdrawals.reduce(
        (sum, m) => sum + (m.productCost || 0) * (m.quantity || 1),
        0
      );
      const totalProductUnitsWithdrawn = productWithdrawals.reduce(
        (sum, m) => sum + (m.quantity || 1),
        0
      );

      // Total egresos (efectivo + valor de compra del producto retirado)
      const totalExpenses = cashExpenses + productWithdrawalsCost;

      const grossProfit = totalRevenue - totalCandyCost;
      const netProfit = grossProfit - totalExpenses;
      const marginPercent = totalRevenue > 0 ? (netProfit / totalRevenue) * 100 : 0;

      const isReopened = (s.notes || '').includes('Reabierta');

      return {
        shift: s,
        salesCount: shiftTx.length,
        cancelledCount: cancelledTx.length,
        totalRevenue,
        totalCandyCost,
        cashExpenses,
        productWithdrawals,
        productWithdrawalsCost,
        totalProductUnitsWithdrawn,
        expenses: totalExpenses,
        grossProfit,
        netProfit,
        marginPercent,
        itemsBreakdown: Array.from(itemsMap.values()).sort((a, b) => b.profit - a.profit),
        isReopened,
      };
    });
  }, [allShifts, transactions, productCostMap]);

  // Métricas acumuladas globales de ganancia
  const globalProfitTotals = useMemo(() => {
    let rev = 0;
    let cost = 0;
    let expCash = 0;
    let expProd = 0;
    let exp = 0;
    let net = 0;

    for (const r of shiftProfitReports) {
      rev += r.totalRevenue;
      cost += r.totalCandyCost;
      expCash += r.cashExpenses;
      expProd += r.productWithdrawalsCost;
      exp += r.expenses;
      net += r.netProfit;
    }

    const margin = rev > 0 ? (net / rev) * 100 : 0;
    return { rev, cost, expCash, expProd, exp, net, margin };
  }, [shiftProfitReports]);

  // ─────────────────────────────────────────────────────────────────────────────
  // REPORTES Y ALERTAS ADMINISTRATIVAS
  // ─────────────────────────────────────────────────────────────────────────────
  // 1. Tickets cancelados
  const cancelledTransactions = useMemo(() => {
    return transactions.filter((t) => t.status === 'Cancelada' || t.status === 'Anulado');
  }, [transactions]);

  const totalCancelledAmount = useMemo(() => {
    return cancelledTransactions.reduce((sum, t) => sum + t.total, 0);
  }, [cancelledTransactions]);

  // 2. Cajas con diferencias/descuadres
  const unbalancedShifts = useMemo(() => {
    return allShifts.filter((s) => s.status === 'Cerrada' && (s.difference ?? 0) !== 0);
  }, [allShifts]);

  // 3. Cajas que fueron reabiertas (por notas del turno o por registro de auditoría REAPERTURA_CAJA)
  const reopenAuditByShiftId = useMemo(() => {
    const map = new Map<string, AuditLog[]>();
    for (const log of auditLogs) {
      if (log.action === 'REAPERTURA_CAJA' && log.entityId) {
        const list = map.get(log.entityId) || [];
        list.push(log);
        map.set(log.entityId, list);
      }
    }
    return map;
  }, [auditLogs]);

  const reopenedShifts = useMemo(() => {
    return allShifts.filter(
      (s) => (s.notes || '').includes('Reabierta') || reopenAuditByShiftId.has(s.id)
    );
  }, [allShifts, reopenAuditByShiftId]);

  // ─────────────────────────────────────────────────────────────────────────────
  // MÉTRICAS GENERALES DE VENTAS
  // ─────────────────────────────────────────────────────────────────────────────
  const completedTx = useMemo(() => transactions.filter((t) => t.status === 'Completado'), [transactions]);
  const totalSales = useMemo(() => completedTx.reduce((s, t) => s + t.total, 0), [completedTx]);
  const avgTicket = completedTx.length > 0 ? totalSales / completedTx.length : 0;
  const lowStockCount = useMemo(
    () =>
      products.filter(
        (p) => !p.isService && p.category !== 'Servicios' && p.stock > 0 && p.stock < p.minStock
      ).length,
    [products]
  );

  const cashSales = useMemo(
    () => completedTx.filter((t) => t.paymentMethod === 'Efectivo').reduce((s, t) => s + t.total, 0),
    [completedTx]
  );
  const cardSales = useMemo(
    () => completedTx.filter((t) => t.paymentMethod === 'Tarjeta').reduce((s, t) => s + t.total, 0),
    [completedTx]
  );
  const qrSales = useMemo(
    () => completedTx.filter((t) => t.paymentMethod === 'QR/Transferencia').reduce((s, t) => s + t.total, 0),
    [completedTx]
  );

  const hourlySales = useMemo(() => {
    const hours = ['08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20'];
    return hours.map((hour) => {
      const value = completedTx
        .filter((t) => {
          const tHour = t.time.split(':')[0]?.padStart(2, '0');
          return tHour === hour;
        })
        .reduce((s, t) => s + t.total, 0);
      return { hour, value };
    });
  }, [completedTx]);

  const maxHourly = useMemo(() => Math.max(1, ...hourlySales.map((d) => d.value)), [hourlySales]);

  // Top 5 Dulces (Excluye impresiones y servicios)
  const topProducts = useMemo(() => {
    const map = new Map<string, { units: number; revenue: number; emoji: string }>();
    for (const t of completedTx) {
      for (const item of t.items) {
        const prod = products.find((p) => p.name === item.name || p.id === item.name);
        const isService =
          t.saleType === 'print_auto' ||
          t.saleType === 'print_manual' ||
          prod?.isService ||
          prod?.category === 'Servicios' ||
          item.name.toLowerCase().includes('impresión') ||
          item.name.toLowerCase().includes('impresion');

        // Los servicios NO entran al top de dulces
        if (isService) continue;

        const existing = map.get(item.name) || {
          units: 0,
          revenue: 0,
          emoji: prod?.emoji || '🍬',
        };
        existing.units += item.quantity;
        existing.revenue += item.price * item.quantity;
        map.set(item.name, existing);
      }
    }

    return Array.from(map.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [completedTx, products]);

  // Ranking de Servicios de Impresión más pedidos
  const topServices = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        paperSize: string;
        colorMode: string;
        isColor: boolean;
        units: number;
        revenue: number;
        ordersCount: number;
      }
    >();

    for (const t of completedTx) {
      for (const item of t.items) {
        const prod = products.find((p) => p.name === item.name || p.id === item.name);
        const isService =
          t.saleType === 'print_auto' ||
          t.saleType === 'print_manual' ||
          prod?.isService ||
          prod?.category === 'Servicios' ||
          item.name.toLowerCase().includes('impresión') ||
          item.name.toLowerCase().includes('impresion');

        if (!isService) continue;

        const lower = item.name.toLowerCase();
        let paperSize = 'Carta';
        if (lower.includes('a4')) paperSize = 'A4';
        else if (lower.includes('doble carta')) paperSize = 'Doble Carta';
        else if (lower.includes('oficio') || lower.includes('legal')) paperSize = 'Oficio';
        else if (lower.includes('carta')) paperSize = 'Carta';

        const isColor = lower.includes('color') && !lower.includes('sin color');
        const colorMode = isColor ? 'Color' : 'Blanco y Negro';
        const key = `${paperSize}_${colorMode}`;
        const displayName = `Impresión ${paperSize} (${colorMode})`;

        const existing = map.get(key) || {
          key,
          name: displayName,
          paperSize,
          colorMode,
          isColor,
          units: 0,
          revenue: 0,
          ordersCount: 0,
        };

        existing.units += item.quantity;
        existing.revenue += item.price * item.quantity;
        existing.ordersCount += 1;
        map.set(key, existing);
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);
  }, [completedTx, products]);

  // Auditoría filtrada
  const filteredAudit = useMemo(() => {
    return auditLogs.filter((log) => {
      const matchModule =
        auditFilterModule === 'Todos' ||
        (log.entityType && log.entityType.toLowerCase() === auditFilterModule.toLowerCase()) ||
        log.action.toLowerCase().includes(auditFilterModule.toLowerCase());
      const matchSearch =
        log.action.toLowerCase().includes(auditSearch.toLowerCase()) ||
        log.details.toLowerCase().includes(auditSearch.toLowerCase()) ||
        log.user.toLowerCase().includes(auditSearch.toLowerCase());
      return matchModule && matchSearch;
    });
  }, [auditLogs, auditFilterModule, auditSearch]);

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 bg-[#faf7f5]">
      {/* Encabezado y Selector de Reportes */}
      <div className="bg-white rounded-3xl border border-rose-100 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-brand-500" />
            <h2 className="text-xl font-bold text-slate-800">Reportes de Rendimiento y Control</h2>
          </div>
          <p className="text-xs text-slate-400">
            Sucursal Cochabamba - Tiquipaya · Cálculo de ganancia líquida por caja y alertas de control administrativo
          </p>
        </div>

        {/* Pestañas del módulo */}
        <div className="flex bg-rose-50/60 p-1 rounded-2xl border border-rose-100/80 self-start md:self-auto overflow-x-auto max-w-full">
          <button
            onClick={() => setActiveTab('metrics')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'metrics'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            Métricas de Ventas
          </button>

          <button
            onClick={() => setActiveTab('box_profit')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'box_profit'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <DollarSign className="w-3.5 h-3.5" />
            Ganancia por Caja
          </button>

          {isAdmin && (
            <button
              onClick={() => setActiveTab('admin_control')}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                activeTab === 'admin_control'
                  ? 'bg-white text-brand-600 shadow-sm'
                  : 'text-slate-600 hover:text-brand-600'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
              Alertas & Control Admin
              {cancelledTransactions.length > 0 && (
                <span className="w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                  {cancelledTransactions.length}
                </span>
              )}
            </button>
          )}

          <button
            onClick={() => setActiveTab('audit')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Registro de Auditoría
          </button>
        </div>
      </div>

      {/* ─────────────────────────────────────────────────────────────────────────────
          1. PESTAÑA: GANANCIA LÍQUIDA POR CADA CAJA
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'box_profit' && (
        <div className="space-y-6">
          {/* Tarjetas de Resumen Global de Ganancia */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <ProfitKPICard
              label="Ganancia Líquida Total"
              value={formatBs(globalProfitTotals.net)}
              sub={`Margen neto global del ${globalProfitTotals.margin.toFixed(1)}%`}
              gradient="from-emerald-500 to-teal-600"
              icon={DollarSign}
            />
            <ProfitKPICard
              label="Venta Bruta en Cajas"
              value={formatBs(globalProfitTotals.rev)}
              sub="Ingresos brutos cobrados"
              gradient="from-brand-500 to-accent-500"
              icon={Receipt}
            />
            <ProfitKPICard
              label="Costo de Dulces Vendidos"
              value={formatBs(globalProfitTotals.cost)}
              sub="Valor de compra al proveedor"
              gradient="from-slate-700 to-slate-800"
              icon={Coins}
            />
            <ProfitKPICard
              label="Gastos de Caja Registrados"
              value={formatBs(globalProfitTotals.exp)}
              sub="Egresos y gastos operativos"
              gradient="from-rose-500 to-rose-600"
              icon={Banknote}
            />
          </div>

          {/* Listado y Análisis Detallado por Cada Caja */}
          <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm space-y-4">
            <div>
              <h3 className="text-base font-bold text-slate-800">
                Rendimiento y Ganancia por Turno de Caja ({shiftProfitReports.length} Cajas Registradas)
              </h3>
              <p className="text-xs text-slate-400">
                Cálculo del líquido obtenido en cada turno restando el costo de compra de cada dulce y los gastos operativos de caja
              </p>
            </div>

            {shiftProfitReports.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                No hay turnos ni ventas registradas para calcular ganancias.
              </div>
            ) : (
              <div className="space-y-4">
                {(() => {
                  const totalBoxProfitPages = Math.max(1, Math.ceil(shiftProfitReports.length / BOXES_PER_PAGE));
                  const safeBoxProfitPage = Math.min(boxProfitPage, totalBoxProfitPages);
                  const paginatedBoxReports = shiftProfitReports.slice(
                    (safeBoxProfitPage - 1) * BOXES_PER_PAGE,
                    safeBoxProfitPage * BOXES_PER_PAGE
                  );

                  return (
                    <>
                      {paginatedBoxReports.map((report) => {
                        const s = report.shift;
                        const isExpanded = expandedShiftId === s.id;
                        const isCurrent = currentShift?.id === s.id && s.status === 'Abierta';

                        return (
                          <div
                            key={s.id}
                            className="rounded-2xl border border-slate-200 hover:border-brand-300 bg-white transition-all overflow-hidden"
                          >
                            {/* Cabecera de la Caja */}
                            <div className="p-4 bg-slate-50/70 border-b border-slate-100 flex flex-col md:flex-row md:items-center justify-between gap-3">
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                    isCurrent
                                      ? 'bg-emerald-100 text-emerald-700 animate-pulse'
                                      : 'bg-slate-200 text-slate-700'
                                  }`}
                                >
                                  {isCurrent ? <LockOpen className="w-5 h-5" /> : <Lock className="w-5 h-5" />}
                                </div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-slate-800 text-sm">
                                      {s.cashRegister} · {s.date}
                                    </span>
                                    <span
                                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                                        isCurrent
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-slate-100 text-slate-600 border-slate-200'
                                      }`}
                                    >
                                      {isCurrent ? 'Turno Actual Abierto' : 'Turno Cerrado'}
                                    </span>
                                    {report.isReopened && (
                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">
                                        Reabierta por Admin
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-500">
                                    Cajero: <strong className="text-slate-700">{s.cashier}</strong> · Horario:{' '}
                                    {s.openingTime} → {s.closingTime || 'Actual'}
                                  </p>
                                </div>
                              </div>

                              {/* Indicadores rápidos de la caja */}
                              <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className="text-right">
                                  <span className="text-[10px] font-semibold text-slate-400 block uppercase">
                                    Ganancia Líquida
                                  </span>
                                  <span
                                    className={`text-base font-bold ${
                                      report.netProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'
                                    }`}
                                  >
                                    {formatBs(report.netProfit)}
                                  </span>
                                  <span className="text-[11px] text-slate-500 block">
                                    Margen: {report.marginPercent.toFixed(1)}%
                                  </span>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => setExpandedShiftId(isExpanded ? null : s.id)}
                                  className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 transition-colors flex items-center gap-1 cursor-pointer"
                                >
                                  {isExpanded ? 'Ocultar Detalle' : 'Ver Desglose'}
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                              </div>
                            </div>

                            {/* Fila de Métricas Financieras de esta Caja */}
                            <div className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs border-b border-slate-100 bg-white">
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                                <span className="text-[10px] text-slate-400 font-medium block">Ventas Brutas ({report.salesCount})</span>
                                <span className="text-sm font-bold text-slate-800">{formatBs(report.totalRevenue)}</span>
                              </div>
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                                <span className="text-[10px] text-slate-400 font-medium block">Costo de Dulces (Compra)</span>
                                <span className="text-sm font-bold text-slate-600">{formatBs(report.totalCandyCost)}</span>
                              </div>
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                                <span className="text-[10px] text-slate-400 font-medium block">Margen Bruto de Venta</span>
                                <span className="text-sm font-bold text-slate-800">{formatBs(report.grossProfit)}</span>
                              </div>
                              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                                <div className="flex items-center justify-between">
                                  <span className="text-[10px] text-slate-400 font-medium block">Egresos / Gastos</span>
                                  {report.productWithdrawals.length > 0 && (
                                    <span className="text-[9px] font-bold text-amber-700 bg-amber-100 px-1 rounded">
                                      +{report.totalProductUnitsWithdrawn}u prod
                                    </span>
                                  )}
                                </div>
                                <span className="text-sm font-bold text-rose-600">{formatBs(report.expenses)}</span>
                                <span className="text-[10px] text-slate-400 block truncate">
                                  Ef: {formatBs(report.cashExpenses)} {report.productWithdrawalsCost > 0 ? `· Prod: ${formatBs(report.productWithdrawalsCost)}` : ''}
                                </span>
                              </div>
                              <div className="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-100 col-span-2 sm:col-span-1">
                                <span className="text-[10px] text-emerald-800 font-bold block">Ganancia Neta Líquida</span>
                                <span className="text-sm font-bold text-emerald-700">{formatBs(report.netProfit)}</span>
                                <span className="text-[10px] text-emerald-600 block">Margen neto: {report.marginPercent.toFixed(1)}%</span>
                              </div>
                            </div>

                            {/* Desglose Expandible de la Caja */}
                            {isExpanded && (
                              <div className="p-4 bg-slate-50/50 space-y-4 animate-fade-in">
                                {s.notes && (
                                  <div className="p-3 bg-white rounded-xl border border-slate-200 text-xs text-slate-600">
                                    <strong className="text-slate-800">Comentario / Nota del Arqueo:</strong> "{s.notes}"
                                  </div>
                                )}

                                {/* Tabla de Retiros de Producto Declarados */}
                                {report.productWithdrawals.length > 0 && (
                                  <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200/80 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                                        <PackageMinus className="w-4 h-4 text-amber-600" />
                                        Retiros de Producto Declarados ({report.productWithdrawals.length} registros · {report.totalProductUnitsWithdrawn} unidades · Costo total: {formatBs(report.productWithdrawalsCost)})
                                      </span>
                                      <span className="text-[10px] text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full font-bold">
                                        Descontado de Inventario & Registrado en Auditoría
                                      </span>
                                    </div>
                                    <div className="overflow-x-auto rounded-lg border border-amber-200 bg-white">
                                      <table className="w-full text-left text-xs">
                                        <thead className="bg-amber-50/70 text-amber-800 text-[10px] font-bold uppercase border-b border-amber-200">
                                          <tr>
                                            <th className="py-2 px-3">Producto / Dulce Retirado</th>
                                            <th className="py-2 px-3 text-center">Cantidad</th>
                                            <th className="py-2 px-3 text-right">Costo Unit. Compra</th>
                                            <th className="py-2 px-3 text-right">Costo Total</th>
                                            <th className="py-2 px-3">Motivo / Justificación Declarada</th>
                                            <th className="py-2 px-3 text-right">Hora</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-amber-100">
                                          {report.productWithdrawals.map((m, idx) => (
                                            <tr key={idx} className="hover:bg-amber-50/30">
                                              <td className="py-2 px-3 font-semibold text-slate-800">
                                                {m.productName || 'Producto no especificado'}
                                              </td>
                                              <td className="py-2 px-3 text-center font-bold text-amber-800 font-mono">
                                                {m.quantity || 1} u
                                              </td>
                                              <td className="py-2 px-3 text-right text-slate-600 font-mono">
                                                {formatBs(m.productCost || 0)}
                                              </td>
                                              <td className="py-2 px-3 text-right font-bold text-rose-700 font-mono">
                                                {formatBs((m.productCost || 0) * (m.quantity || 1))}
                                              </td>
                                              <td className="py-2 px-3 text-slate-700 font-medium">
                                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100/70 text-amber-900 font-semibold text-[11px]">
                                                  "{m.notes || 'Sin justificación'}"
                                                </span>
                                              </td>
                                              <td className="py-2 px-3 text-right text-slate-400 font-mono text-[11px]">
                                                {m.time}
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    </div>
                                  </div>
                                )}

                                {/* Desglose de Dulces Vendidos */}
                                <div className="space-y-2">
                                  <h4 className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                                    <Sparkles className="w-3.5 h-3.5 text-brand-500" />
                                    Desglose de Dulces Vendidos ({report.itemsBreakdown.length} productos distintos)
                                  </h4>

                                  {report.itemsBreakdown.length === 0 ? (
                                    <p className="text-xs text-slate-400 py-3 text-center bg-white rounded-xl border border-slate-200">
                                      No hay ventas de dulces registradas en este turno aún.
                                    </p>
                                  ) : (
                                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                                      <table className="w-full text-left text-xs">
                                        <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                                          <tr>
                                            <th className="py-2 px-3">Dulce / Producto</th>
                                            <th className="py-2 px-3 text-center">Cant. Vendida</th>
                                            <th className="py-2 px-3 text-right">Precio Venta (U)</th>
                                            <th className="py-2 px-3 text-right">Costo Compra (U)</th>
                                            <th className="py-2 px-3 text-right">Ganancia (U)</th>
                                            <th className="py-2 px-3 text-right">Venta Total</th>
                                            <th className="py-2 px-3 text-right font-bold text-emerald-700">Ganancia Líquida</th>
                                            <th className="py-2 px-3 text-center">Margen</th>
                                          </tr>
                                        </thead>
                                        <tbody className="divide-y divide-slate-100">
                                          {report.itemsBreakdown.map((item) => {
                                            const unitProfit = item.unitPrice - item.unitCost;
                                            const margin = item.totalRevenue > 0 ? (item.profit / item.totalRevenue) * 100 : 0;

                                            return (
                                              <tr key={item.name} className="hover:bg-slate-50/60">
                                                <td className="py-2 px-3 font-semibold text-slate-800 flex items-center gap-2">
                                                  <span>{item.emoji}</span>
                                                  <span>{item.name}</span>
                                                </td>
                                                <td className="py-2 px-3 text-center font-bold text-slate-700">
                                                  {item.quantity}
                                                </td>
                                                <td className="py-2 px-3 text-right text-slate-600 font-mono">
                                                  {formatBs(item.unitPrice)}
                                                </td>
                                                <td className="py-2 px-3 text-right text-slate-500 font-mono">
                                                  {formatBs(item.unitCost)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-semibold text-slate-700 font-mono">
                                                  {formatBs(unitProfit)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-bold text-slate-800 font-mono">
                                                  {formatBs(item.totalRevenue)}
                                                </td>
                                                <td className="py-2 px-3 text-right font-bold text-emerald-600 font-mono">
                                                  +{formatBs(item.profit)}
                                                </td>
                                                <td className="py-2 px-3 text-center">
                                                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700">
                                                    {margin.toFixed(0)}%
                                                  </span>
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Barra de Paginación de Cajas */}
                      {totalBoxProfitPages > 1 && (
                        <div className="p-4 bg-slate-50/70 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
                          <span className="text-slate-500 font-medium">
                            Mostrando página <strong>{safeBoxProfitPage}</strong> de <strong>{totalBoxProfitPages}</strong> ({shiftProfitReports.length} cajas registradas)
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              onClick={() => setBoxProfitPage((p) => Math.max(1, p - 1))}
                              disabled={safeBoxProfitPage <= 1}
                              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                            </button>
                            {Array.from({ length: totalBoxProfitPages }, (_, i) => i + 1).map((num) => (
                              <button
                                key={num}
                                onClick={() => setBoxProfitPage(num)}
                                className={`w-8 h-8 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
                                  safeBoxProfitPage === num
                                    ? 'bg-brand-500 text-white shadow-sm'
                                    : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                                }`}
                              >
                                {num}
                              </button>
                            ))}
                            <button
                              onClick={() => setBoxProfitPage((p) => Math.min(totalBoxProfitPages, p + 1))}
                              disabled={safeBoxProfitPage >= totalBoxProfitPages}
                              className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-slate-700 hover:bg-slate-100 disabled:opacity-40 disabled:cursor-not-allowed font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              Siguiente <ChevronRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          2. PESTAÑA: ALERTAS & CONTROL ADMINISTRATIVO (EXCLUSIVO ADMIN)
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'admin_control' && isAdmin && (
        <div className="space-y-6">
          {/* Métricas de Control */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Ban className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs text-slate-400 font-medium">Tickets Anulados</span>
                <p className="text-xl font-bold text-slate-800">{cancelledTransactions.length}</p>
                <p className="text-[11px] text-rose-600 font-semibold">{formatBs(totalCancelledAmount)} devueltos</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <LockOpen className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs text-slate-400 font-medium">Cajas Reabiertas</span>
                <p className="text-xl font-bold text-slate-800">{reopenedShifts.length}</p>
                <p className="text-[11px] text-amber-600 font-semibold">Desbloqueadas para corrección</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div>
                <span className="text-xs text-slate-400 font-medium">Cajas con Descuadre</span>
                <p className="text-xl font-bold text-slate-800">{unbalancedShifts.length}</p>
                <p className="text-[11px] text-sky-600 font-semibold">Con justificación del cajero</p>
              </div>
            </div>
          </div>

          {/* Sección 1: Alertas de Tickets Anulados */}
          <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Ban className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-bold text-slate-800">
                  Control y Alertas de Tickets Anulados ({cancelledTransactions.length})
                </h3>
              </div>
              <span className="text-xs text-rose-700 bg-rose-50 px-3 py-1 rounded-full font-bold border border-rose-200">
                Total Revertido: {formatBs(totalCancelledAmount)}
              </span>
            </div>

            {cancelledTransactions.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                No hay ventas canceladas ni anuladas. La operación está limpia.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Ticket</th>
                      <th className="py-2.5 px-3">Fecha y Hora</th>
                      <th className="py-2.5 px-3">Cajero Original</th>
                      <th className="py-2.5 px-3">Cancelado Por</th>
                      <th className="py-2.5 px-3">Motivo / Justificación</th>
                      <th className="py-2.5 px-3">Productos Restaurados</th>
                      <th className="py-2.5 px-3 text-right">Importe Devuelto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(() => {
                      const totalCancelledPages = Math.max(1, Math.ceil(cancelledTransactions.length / CANCELLED_PER_PAGE));
                      const safeCancelledPage = Math.min(cancelledTxPage, totalCancelledPages);
                      const paginatedCancelledTx = cancelledTransactions.slice(
                        (safeCancelledPage - 1) * CANCELLED_PER_PAGE,
                        safeCancelledPage * CANCELLED_PER_PAGE
                      );

                      return (
                        <>
                          {paginatedCancelledTx.map((tx) => (
                            <tr key={tx.id} className="hover:bg-rose-50/20">
                              <td className="py-2.5 px-3 font-mono font-bold text-rose-700">
                                #{tx.ticketNumber}
                              </td>
                              <td className="py-2.5 px-3 text-slate-500">
                                {tx.date} {tx.time}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 font-medium">
                                {tx.cashier}
                              </td>
                              <td className="py-2.5 px-3 text-slate-700 font-bold">
                                {tx.cancelledBy || 'Administrador'}
                              </td>
                              <td className="py-2.5 px-3">
                                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-semibold text-[11px]">
                                  {tx.cancelReason || 'Sin motivo especificado'}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate" title={tx.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}>
                                {tx.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                              </td>
                              <td className="py-2.5 px-3 text-right font-bold text-rose-600 font-mono">
                                {formatBs(tx.total)}
                              </td>
                            </tr>
                          ))}
                        </>
                      );
                    })()}
                  </tbody>
                </table>
              </div>
            )}

            {/* Paginación de Tickets Anulados */}
            {cancelledTransactions.length > CANCELLED_PER_PAGE && (
              <div className="pt-2 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Página {cancelledTxPage} de {Math.max(1, Math.ceil(cancelledTransactions.length / CANCELLED_PER_PAGE))} ({cancelledTransactions.length} tickets anulados)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setCancelledTxPage((p) => Math.max(1, p - 1))}
                    disabled={cancelledTxPage <= 1}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    onClick={() =>
                      setCancelledTxPage((p) =>
                        Math.min(Math.ceil(cancelledTransactions.length / CANCELLED_PER_PAGE), p + 1)
                      )
                    }
                    disabled={cancelledTxPage >= Math.ceil(cancelledTransactions.length / CANCELLED_PER_PAGE)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sección 2: Cajas Reabiertas y Cajas con Descuadre */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Cajas Reabiertas */}
            <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <LockOpen className="w-5 h-5 text-amber-600" />
                <h3 className="text-base font-bold text-slate-800">
                  Cajas Reabiertas ({reopenedShifts.length})
                </h3>
              </div>

              {reopenedShifts.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Ningún turno cerrado ha requerido reapertura hasta el momento.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {reopenedShifts.map((s) => {
                    const auditReopens = reopenAuditByShiftId.get(s.id) || [];
                    const hasReopenInNotes = (s.notes || '').includes('Reabierta');
                    return (
                      <div key={s.id} className="p-3 rounded-2xl bg-amber-50/50 border border-amber-200 text-xs">
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold text-slate-800">
                            {s.cashRegister} · {s.date} ({s.openingTime} → {s.closingTime || 'Abierta'})
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                            {s.status}
                          </span>
                        </div>
                        <p className="text-slate-600">Cajero responsable: {s.cashier}</p>
                        {hasReopenInNotes && s.notes && (
                          <p className="text-[11px] text-amber-900 mt-1 italic font-medium bg-amber-100/50 p-2 rounded-xl">
                            {s.notes}
                          </p>
                        )}
                        {auditReopens.length > 0 && (
                          <div className="mt-1.5 space-y-1">
                            {auditReopens.map((log) => (
                              <p key={log.id} className="text-[11px] text-amber-900 bg-amber-100/60 p-2 rounded-xl">
                                <strong>{log.timestamp}:</strong> {log.details}
                              </p>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Cajas con Descuadre (Diferencia != 0) */}
            <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                <AlertTriangle className="w-5 h-5 text-sky-600" />
                <h3 className="text-base font-bold text-slate-800">
                  Cajas con Descuadre ({unbalancedShifts.length})
                </h3>
              </div>

              {unbalancedShifts.length === 0 ? (
                <p className="text-xs text-slate-400 text-center py-6">
                  Todos los arqueos cerrados cuadraron al 100% con diferencia Bs 0,00.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {unbalancedShifts.map((s) => {
                    const diff = s.difference ?? 0;
                    return (
                      <div key={s.id} className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs">
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold text-slate-800">
                            {s.cashRegister} · {s.date} ({s.cashier})
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              diff > 0
                                ? 'bg-sky-100 text-sky-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {diff > 0 ? 'Sobrante: +' : 'Faltante: '}{formatBs(diff)}
                          </span>
                        </div>
                        <p className="text-slate-600 text-[11px] mt-1">
                          <strong>Justificación obligatoria registrada:</strong>
                        </p>
                        <p className="text-[11px] text-slate-700 italic bg-white p-2 rounded-xl border border-slate-100 mt-0.5">
                          "{s.notes || 'Sin justificación'}"
                        </p>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          3. PESTAÑA: MÉTRICAS GENERALES DE VENTAS
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'metrics' && (
        <div className="space-y-6">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <KPICard
              icon={DollarSign}
              label="Ventas totales (Bs)"
              value={formatBs(totalSales)}
              subtitle={`${completedTx.length} ventas completadas`}
              gradient="from-brand-500 to-brand-600"
            />
            <KPICard
              icon={Receipt}
              label="Tickets emitidos"
              value={String(transactions.length)}
              subtitle={
                cancelledTransactions.length > 0
                  ? `${cancelledTransactions.length} anulados`
                  : '100% efectivas'
              }
              gradient="from-sky-500 to-sky-600"
            />
            <KPICard
              icon={ShoppingCart}
              label="Ticket promedio (Bs)"
              value={formatBs(avgTicket)}
              subtitle="Por transacción realizada"
              gradient="from-accent-500 to-accent-600"
            />
            <KPICard
              icon={AlertTriangle}
              label="Bajo stock crítico"
              value={String(lowStockCount)}
              subtitle="Productos por reponer"
              gradient="from-orange-500 to-orange-600"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Hourly Sales Chart */}
            <div className="lg:col-span-2 bg-white rounded-3xl border border-rose-100 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-6">
                <div>
                  <h3 className="text-base font-bold text-slate-800">Ventas por hora</h3>
                  <p className="text-xs text-slate-400">Distribución de ingresos según la hora de venta</p>
                </div>
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-rose-50 text-slate-600">
                  Hoy · Turno actual
                </span>
              </div>
              <div className="h-56 flex items-end gap-3 pt-6 pb-2">
                {hourlySales.map((d) => {
                  const heightPercent = (d.value / maxHourly) * 100;
                  return (
                    <div key={d.hour} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                      <div className="text-[10px] font-bold text-slate-600 opacity-0 group-hover:opacity-100 transition-opacity">
                        {d.value > 0 ? formatBs(d.value, 0) : ''}
                      </div>
                      <div
                        className="w-full bg-slate-100 rounded-t-lg group-hover:bg-brand-500 transition-colors relative"
                        style={{ height: `${Math.max(6, heightPercent)}%` }}
                      >
                        <div
                          className="w-full h-full bg-brand-400 rounded-t-lg"
                          style={{ opacity: d.value > 0 ? 1 : 0.2 }}
                        />
                      </div>
                      <span className="text-[11px] font-medium text-slate-400 font-mono">{d.hour}h</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Payment Method Breakdown */}
            <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm flex flex-col justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-800 mb-1">Métodos de cobro</h3>
                <p className="text-xs text-slate-400 mb-6">Proporción por forma de pago recibida</p>

                <div className="space-y-4">
                  <PaymentBar label="Efectivo" amount={cashSales} total={totalSales} color="bg-emerald-500" />
                  <PaymentBar label="QR / Transferencia" amount={qrSales} total={totalSales} color="bg-brand-500" />
                  <PaymentBar label="Tarjeta" amount={cardSales} total={totalSales} color="bg-sky-500" />
                </div>
              </div>

              <div className="pt-6 border-t border-slate-100 mt-6 text-xs text-slate-400">
                Para el desglose de billetes y cierre de turno, consulta el módulo de <strong>Arqueo de caja</strong>.
              </div>
            </div>
          </div>

          {/* Rankings: Top Dulces y Servicios de Impresión */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Top 5 Dulces */}
            <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xl">🍬</span>
                  <h3 className="text-base font-bold text-slate-800">Top 5 Dulces más vendidos</h3>
                </div>
                <p className="text-xs text-slate-400 mb-5">Productos de dulcería con mayor recaudación en caja</p>

                <div className="space-y-3">
                  {topProducts.map((p, idx) => (
                    <div key={p.name} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100">
                      <div className="flex items-center gap-3">
                        <span className="w-6 text-center font-bold text-xs text-slate-400">#{idx + 1}</span>
                        <span className="text-2xl">{p.emoji}</span>
                        <div>
                          <p className="font-semibold text-sm text-slate-800">{p.name}</p>
                          <p className="text-xs text-slate-400">{p.units} unidades vendidas</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-sm text-slate-800">{formatBs(p.revenue)}</p>
                        <p className="text-[11px] text-emerald-600 font-medium">
                          {totalSales > 0 ? ((p.revenue / totalSales) * 100).toFixed(1) : 0}% del total
                        </p>
                      </div>
                    </div>
                  ))}
                  {topProducts.length === 0 && (
                    <p className="text-sm text-slate-400 text-center py-6">Aún no hay ventas de dulces registradas.</p>
                  )}
                </div>
              </div>
            </div>

            {/* Servicios Más Pedidos */}
            <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-7 h-7 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Printer className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-bold text-slate-800">Servicios de Impresión más pedidos</h3>
                </div>
                <p className="text-xs text-slate-400 mb-5">Desglose por formato (A4, Carta, Oficio) y modo de color</p>

                <div className="space-y-3">
                  {topServices.map((s, idx) => (
                    <div key={s.key} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100 hover:border-indigo-100 transition-colors">
                      <div className="flex items-center gap-3">
                        <span className="w-6 text-center font-bold text-xs text-slate-400">#{idx + 1}</span>
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          s.isColor ? 'bg-purple-100 text-purple-700' : 'bg-slate-200 text-slate-700'
                        }`}>
                          {s.isColor ? <Palette className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-bold text-sm text-slate-800">{s.name}</p>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-indigo-50 text-indigo-700 border border-indigo-100">
                              {s.paperSize}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              s.isColor
                                ? 'bg-purple-50 text-purple-700 border-purple-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}>
                              {s.colorMode}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {s.units} página(s) impresas · {s.ordersCount} servicio(s)
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-sm text-slate-800">{formatBs(s.revenue)}</p>
                        <p className="text-[11px] text-indigo-600 font-medium">
                          {totalSales > 0 ? ((s.revenue / totalSales) * 100).toFixed(1) : 0}% del total
                        </p>
                      </div>
                    </div>
                  ))}
                  {topServices.length === 0 && (
                    <p className="text-sm text-slate-400 text-center py-6">Aún no hay impresiones registradas en este período.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────────────────
          4. PESTAÑA: REGISTRO DE AUDITORÍA COMPLETO
         ───────────────────────────────────────────────────────────────────────────── */}
      {activeTab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border border-rose-100 shadow-sm">
              <Search className="w-5 h-5 text-slate-400" />
              <input
                type="text"
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Buscar por usuario, acción o motivo..."
                className="flex-1 bg-transparent text-xs text-slate-700 outline-none"
              />
            </div>
            <select
              value={auditFilterModule}
              onChange={(e) => setAuditFilterModule(e.target.value)}
              className="px-4 py-2.5 rounded-2xl bg-white border border-rose-100 text-xs text-slate-700 outline-none cursor-pointer shadow-sm"
            >
              <option value="Todos">Todos los módulos</option>
              <option value="shift">Cajas / Arqueos</option>
              <option value="transaction">Ventas / Cancelaciones</option>
              <option value="product">Inventario / Precios</option>
              <option value="system">Sistema</option>
            </select>
            <button
              onClick={loadAuditLogs}
              disabled={loadingAudit}
              className="px-4 py-2.5 rounded-2xl bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingAudit ? 'animate-spin' : ''}`} />
              Actualizar
            </button>
          </div>

          <div className="bg-white rounded-3xl border border-rose-100 overflow-hidden shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="px-4 py-3">Fecha y Hora</th>
                    <th className="px-4 py-3">Módulo</th>
                    <th className="px-4 py-3">Acción</th>
                    <th className="px-4 py-3">Usuario</th>
                    <th className="px-4 py-3">Detalles</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    const totalAuditPages = Math.max(1, Math.ceil(filteredAudit.length / AUDIT_PER_PAGE));
                    const safeAuditPage = Math.min(auditPage, totalAuditPages);
                    const paginatedAuditLogs = filteredAudit.slice(
                      (safeAuditPage - 1) * AUDIT_PER_PAGE,
                      safeAuditPage * AUDIT_PER_PAGE
                    );

                    return (
                      <>
                        {paginatedAuditLogs.map((log) => {
                          const isAlert =
                            log.action.includes('CIERRE') ||
                            log.action.includes('CANCEL') ||
                            log.action.includes('REAPERTURA');
                          return (
                            <tr key={log.id} className="hover:bg-slate-50/60 transition-colors">
                              <td className="px-4 py-3 whitespace-nowrap text-slate-500 font-mono">
                                {log.timestamp}
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                                  {log.entityType || 'General'}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold border ${
                                    isAlert
                                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                                      : 'bg-brand-50 text-brand-700 border-brand-200'
                                  }`}
                                >
                                  {log.action}
                                </span>
                              </td>
                              <td className="px-4 py-3 whitespace-nowrap font-semibold text-slate-700">
                                {log.user}
                              </td>
                              <td className="px-4 py-3 text-slate-700 max-w-md font-medium leading-relaxed">
                                {log.details}
                              </td>
                            </tr>
                          );
                        })}
                      </>
                    );
                  })()}
                </tbody>
              </table>
            </div>

            {filteredAudit.length === 0 && (
              <div className="py-12 text-center text-slate-400 text-xs">
                No hay registros de auditoría que coincidan con la búsqueda.
              </div>
            )}

            {/* Paginación de Auditoría */}
            {filteredAudit.length > AUDIT_PER_PAGE && (
              <div className="p-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>
                  Página {auditPage} de {Math.max(1, Math.ceil(filteredAudit.length / AUDIT_PER_PAGE))} ({filteredAudit.length} eventos registrados)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                    disabled={auditPage <= 1}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    Anterior
                  </button>
                  <button
                    onClick={() =>
                      setAuditPage((p) =>
                        Math.min(Math.ceil(filteredAudit.length / AUDIT_PER_PAGE), p + 1)
                      )
                    }
                    disabled={auditPage >= Math.ceil(filteredAudit.length / AUDIT_PER_PAGE)}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed font-medium cursor-pointer"
                  >
                    Siguiente
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTES AUXILIARES UI
// ─────────────────────────────────────────────────────────────────────────────
function ProfitKPICard({
  label,
  value,
  sub,
  gradient,
  icon: Icon,
}: {
  label: string;
  value: string;
  sub: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="bg-white rounded-3xl border border-rose-100 p-5 shadow-sm flex flex-col justify-between">
      <div className="flex items-center justify-between mb-3">
        <span className="text-xs font-semibold text-slate-400">{label}</span>
        <div className={`w-9 h-9 rounded-xl bg-gradient-to-br ${gradient} text-white flex items-center justify-center shadow-sm`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div>
        <span className="text-2xl font-bold text-slate-800 tracking-tight">{value}</span>
        <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>
      </div>
    </div>
  );
}

function KPICard({
  icon: Icon,
  label,
  value,
  subtitle,
  gradient,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  subtitle: string;
  gradient: string;
}) {
  return (
    <div className="bg-white rounded-3xl border border-rose-100 p-5 shadow-sm flex flex-col justify-between">
      <div className="flex items-start justify-between mb-3">
        <div className={`w-10 h-10 rounded-xl bg-gradient-to-br ${gradient} flex items-center justify-center text-white shadow-sm`}>
          <Icon className="w-5 h-5" />
        </div>
      </div>
      <div>
        <p className="text-xs font-semibold text-slate-400 mb-0.5">{label}</p>
        <p className="text-2xl font-bold text-slate-800 tracking-tight">{value}</p>
        <p className="text-xs text-slate-400 mt-1">{subtitle}</p>
      </div>
    </div>
  );
}

function PaymentBar({
  label,
  amount,
  total,
  color,
}: {
  label: string;
  amount: number;
  total: number;
  color: string;
}) {
  const percentage = total > 0 ? (amount / total) * 100 : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs mb-1.5">
        <span className="font-semibold text-slate-700">{label}</span>
        <span className="text-slate-500">
          {formatBs(amount)} ({percentage.toFixed(1)}%)
        </span>
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${percentage}%` }} />
      </div>
    </div>
  );
}
