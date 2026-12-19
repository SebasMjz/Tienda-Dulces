import { useState, useMemo, useEffect } from 'react';
import {
  Vault,
  Banknote,
  Coins,
  TrendingUp,
  TrendingDown,
  Plus,
  Minus,
  Lock,
  LockOpen,
  History,
  Calculator,
  AlertTriangle,
  CheckCircle2,
  X,
  Receipt,
  CreditCard,
  QrCode,
  Search,
  ArrowLeft,
  Printer,
  Ban,
  Edit3,
  ShieldCheck,
  Clock,
  Calendar,
  RefreshCw,
  FileText,
  Eye,
  ChevronLeft,
  ChevronRight,
  PackageMinus,
  Sparkles,
  Check,
  PackageCheck,
  ClipboardCheck,
  ArrowRight,
  ArrowLeftRight,
  Boxes,
} from 'lucide-react';
import type {
  CashShift,
  CashMovement,
  DenominationCount,
  User,
  EnabledPayments,
  Transaction,
  AuditLog,
  Product,
} from '@/types';
import { BS_DENOMINATIONS, CATEGORIES, CATEGORY_COLORS, CATEGORY_PILL_BG } from '@/constants';
import { formatBs } from '@/utils/currency';
import { getLocalDateString } from '@/utils/date';
import { auditService } from '@/services/auditService';
import { printService } from '@/services/printService';

interface CashRegisterProps {
  shift: CashShift | null;
  history: CashShift[];
  onOpenShift: (newShift: CashShift) => Promise<void>;
  onCloseShift: (closedShift: CashShift) => Promise<void>;
  onAddMovement: (shiftId: string, movement: CashMovement) => Promise<void>;
  currentUser: User;
  enabledPayments: EnabledPayments;
  transactions?: Transaction[];
  products?: Product[];
  categories?: string[];
  onProductWithdrawal?: (productId: string, quantity: number, reason: string) => Promise<void>;
  onCancelSale?: (transactionId: string, reason: string) => Promise<void>;
  onUpdateSale?: (
    transactionId: string,
    updates: { paymentMethod: Transaction['paymentMethod']; paymentReference?: string },
    reason: string
  ) => Promise<void>;
  onReopenShift?: (shiftId: string, reason: string) => Promise<void>;
}

function cashExpected(shift: CashShift): number {
  let total = 0;
  for (const m of shift.movements) {
    if (m.type === 'Fondo inicial' || m.type === 'Ingreso') total += Math.abs(m.amount);
    else if (m.type === 'Retiro' || m.type === 'Gasto') {
      // Solo resta si fue movimiento en dinero (no en producto que ya tiene amount 0)
      if (m.movementKind !== 'producto') total -= Math.abs(m.amount);
    } else if (m.type === 'Venta' && m.paymentMethod === 'Efectivo') total += m.amount;
  }
  return Math.round(total * 100) / 100;
}

function methodExpected(shift: CashShift, method: 'Efectivo' | 'Tarjeta' | 'QR/Transferencia'): number {
  const total = shift.movements
    .filter((m) => m.type === 'Venta' && m.paymentMethod === method)
    .reduce((s, m) => s + m.amount, 0);
  return Math.round(total * 100) / 100;
}

function nonCashTotals(shift: CashShift) {
  const card = methodExpected(shift, 'Tarjeta');
  const qr = methodExpected(shift, 'QR/Transferencia');
  const cashSales = methodExpected(shift, 'Efectivo');
  return { card, qr, cashSales };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function CashRegister({
  shift,
  history,
  onOpenShift,
  onCloseShift,
  onAddMovement,
  currentUser,
  enabledPayments,
  transactions = [],
  products = [],
  categories,
  onProductWithdrawal,
  onCancelSale,
  onUpdateSale,
  onReopenShift,
}: CashRegisterProps) {
  const [activeTab, setActiveTab] = useState<'current' | 'history' | 'audit'>('current');
  const [inspectingShift, setInspectingShift] = useState<CashShift | null>(null);

  // Toggle de declaración de arqueo
  const [showDeclaration, setShowDeclaration] = useState(false);
  const [notesError, setNotesError] = useState(false);

  // Estados para el flujo de Declaración y Cierre en Pantalla Completa
  const [closingStep, setClosingStep] = useState<1 | 2>(1);
  const [stockSearch, setStockSearch] = useState('');
  const [stockCategory, setStockCategory] = useState<string>('Todas');
  const [stockConfirmations, setStockConfirmations] = useState<
    Record<string, { confirmed: boolean; physicalStock: number }>
  >({});

  // Estados de arqueo en vivo
  const [denoms, setDenoms] = useState<DenominationCount[]>(
    BS_DENOMINATIONS.map((d) => ({ ...d, quantity: 0 }))
  );
  const [manualCount, setManualCount] = useState('');
  const [useManual, setUseManual] = useState(true);
  const [countedCard, setCountedCard] = useState('');
  const [countedQr, setCountedQr] = useState('');
  const [cardReference, setCardReference] = useState('');
  const [qrReference, setQrReference] = useState('');
  const [notes, setNotes] = useState('');
  const [showMovementModal, setShowMovementModal] = useState<null | 'Ingreso' | 'Retiro' | 'Gasto' | 'Producto'>(null);
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [showConfirmClose, setShowConfirmClose] = useState(false);
  const [closedOk, setClosedOk] = useState(false);

  // Estados para cancelar y editar venta
  const [cancellingTx, setCancellingTx] = useState<Transaction | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [editMethod, setEditMethod] = useState<Transaction['paymentMethod']>('Efectivo');
  const [editReference, setEditReference] = useState('');
  const [editReason, setEditReason] = useState('');
  const [isEditing, setIsEditing] = useState(false);

  // Estados para reabrir caja
  const [reopenTargetShift, setReopenTargetShift] = useState<CashShift | null>(null);
  const [reopenReason, setReopenReason] = useState('');
  const [isReopening, setIsReopening] = useState(false);

  // Paginación y filtros de Historial de Arqueos
  const [historyPage, setHistoryPage] = useState(1);
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const historyPerPage = 6;

  // Paginación de Auditoría
  const [auditPage, setAuditPage] = useState(1);
  const auditPerPage = 12;

  // Auditoría en vivo
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const fetchAuditLogs = async () => {
    setAuditLoading(true);
    try {
      const logs = await auditService.getAll();
      const relevant = logs.filter(
        (l) =>
          l.entityType === 'shift' ||
          l.entityType === 'transaction' ||
          l.action.includes('CAJA') ||
          l.action.includes('VENTA') ||
          l.action.includes('RETIRO')
      );
      setAuditLogs(relevant);
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'audit') {
      fetchAuditLogs();
    }
  }, [activeTab]);

  const expected = useMemo(() => (shift ? cashExpected(shift) : 0), [shift]);
  const totals = useMemo(() => (shift ? nonCashTotals(shift) : { card: 0, qr: 0, cashSales: 0 }), [shift]);

  const countedByDenoms = denoms.reduce((s, d) => s + d.value * d.quantity, 0);
  const counted = useManual ? parseFloat(manualCount) || 0 : countedByDenoms;
  const difference = round2(counted - expected);

  const expectedCard = enabledPayments.card ? totals.card : 0;
  const expectedQr = enabledPayments.qr ? totals.qr : 0;
  const countedCardNum = enabledPayments.card ? parseFloat(countedCard) || 0 : 0;
  const countedQrNum = enabledPayments.qr ? parseFloat(countedQr) || 0 : 0;
  const cardDifference = round2(countedCardNum - expectedCard);
  const qrDifference = round2(countedQrNum - expectedQr);
  const totalDifference = round2(difference + cardDifference + qrDifference);
  const totalExpected = round2(expected + expectedCard + expectedQr);
  const totalCounted = round2(counted + countedCardNum + countedQrNum);

  const isUnbalanced = totalDifference !== 0;
  const isShiftOpen = shift?.status === 'Abierta';
  const canOperate = currentUser.role !== 'Cajero' || isShiftOpen;
  const isAdmin = currentUser.role === 'Administrador';

  const baseCategories = categories && categories.length > 0 ? categories : CATEGORIES;
  const physicalCategories = useMemo(
    () => baseCategories.filter((c) => c !== 'Servicios'),
    [baseCategories]
  );

  const physicalProducts = useMemo(() => {
    return products.filter((p) => !p.isService && p.category !== 'Servicios');
  }, [products]);

  // Inicializar confirmaciones cuando se abre la declaración
  useEffect(() => {
    if (showDeclaration && physicalProducts.length > 0) {
      setStockConfirmations((prev) => {
        const next = { ...prev };
        let hasChanges = false;
        for (const p of physicalProducts) {
          if (!next[p.id]) {
            next[p.id] = { confirmed: false, physicalStock: p.stock };
            hasChanges = true;
          }
        }
        return hasChanges ? next : prev;
      });
    }
  }, [showDeclaration, physicalProducts]);

  const filteredStockProducts = useMemo(() => {
    return physicalProducts.filter((p) => {
      const matchCat = stockCategory === 'Todas' || p.category === stockCategory;
      const matchSearch =
        !stockSearch.trim() ||
        p.name.toLowerCase().includes(stockSearch.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(stockSearch.toLowerCase()));
      return matchCat && matchSearch;
    });
  }, [physicalProducts, stockCategory, stockSearch]);

  const confirmedStockCount = useMemo(() => {
    return physicalProducts.filter((p) => stockConfirmations[p.id]?.confirmed).length;
  }, [physicalProducts, stockConfirmations]);

  const allStockConfirmed = physicalProducts.length > 0 && confirmedStockCount === physicalProducts.length;

  const stockDiscrepancies = useMemo(() => {
    return physicalProducts.filter((p) => {
      const conf = stockConfirmations[p.id];
      if (!conf) return false;
      return conf.confirmed && conf.physicalStock !== p.stock;
    });
  }, [physicalProducts, stockConfirmations]);

  const handleConfirmAllStock = () => {
    const updated: Record<string, { confirmed: boolean; physicalStock: number }> = {};
    for (const p of physicalProducts) {
      updated[p.id] = {
        confirmed: true,
        physicalStock: stockConfirmations[p.id]?.physicalStock ?? p.stock,
      };
    }
    setStockConfirmations(updated);
  };

  const handleToggleStockConfirm = (p: Product) => {
    setStockConfirmations((prev) => {
      const cur = prev[p.id];
      const isConf = Boolean(cur?.confirmed);
      return {
        ...prev,
        [p.id]: {
          confirmed: !isConf,
          physicalStock: cur ? cur.physicalStock : p.stock,
        },
      };
    });
  };

  const handleUpdatePhysicalQty = (p: Product, qty: number) => {
    const safeQty = Math.max(0, qty);
    setStockConfirmations((prev) => ({
      ...prev,
      [p.id]: {
        confirmed: true,
        physicalStock: safeQty,
      },
    }));
  };

  const currentShiftTransactions = useMemo(() => {
    if (!shift) return [];
    return transactions.filter((t) => t.shiftId === shift.id);
  }, [transactions, shift]);

  const setQty = (value: number, qty: number) => {
    setDenoms((prev) => prev.map((d) => (d.value === value ? { ...d, quantity: Math.max(0, qty) } : d)));
  };

  // Agregar movimiento en dinero (Ingreso, Retiro, Gasto)
  const addMovement = async (type: 'Ingreso' | 'Retiro' | 'Gasto', amount: number, description: string) => {
    if (!shift) return;
    const movement: CashMovement = {
      id: `m${Date.now()}`,
      time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      type,
      movementKind: 'dinero',
      description,
      amount: type === 'Ingreso' ? Math.abs(amount) : -Math.abs(amount),
      user: currentUser.name,
    };
    try {
      await onAddMovement(shift.id, movement);
      setShowMovementModal(null);

      auditService.log(
        'MOVIMIENTO_CAJA',
        `${type} manual de ${formatBs(amount)} en ${shift.cashRegister}. Motivo: ${description}`,
        currentUser.name,
        'shift',
        shift.id
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Error al registrar movimiento de caja: ${msg}`);
    }
  };

  // Agregar retiro de producto / merma / degustación
  const addProductWithdrawal = async (product: Product, quantity: number, reason: string) => {
    if (!shift) return;
    const unitCost = product.cost || 0;
    const totalCostValue = round2(unitCost * quantity);
    const desc = `Retiro de Producto: ${quantity}x ${product.name} (Motivo: ${reason})`;

    const movement: CashMovement = {
      id: `m_prod_${Date.now()}`,
      time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      type: 'Retiro',
      movementKind: 'producto',
      productId: product.id,
      productName: product.name,
      quantity,
      productCost: unitCost,
      description: desc,
      amount: 0, // No afecta el cajón de dinero físico
      user: currentUser.name,
    };

    try {
      await onAddMovement(shift.id, movement);

      if (onProductWithdrawal) {
        await onProductWithdrawal(product.id, quantity, reason);
      }

      setShowMovementModal(null);

      auditService.log(
        'RETIRO_PRODUCTO',
        `Retiro de producto de inventario en ${shift.cashRegister}: ${quantity}x ${product.name} (Valor costo: ${formatBs(totalCostValue)}). Motivo: ${reason}`,
        currentUser.name,
        'product',
        product.id
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`Error al registrar retiro de producto: ${msg}`);
    }
  };

  const handleTryCloseShift = () => {
    if (isUnbalanced && !notes.trim()) {
      setNotesError(true);
      return;
    }
    setNotesError(false);
    setShowConfirmClose(true);
  };

  const handleCloseShift = async () => {
    if (!shift) return;

    let stockNotesPart = '';
    if (stockDiscrepancies.length > 0) {
      const discList = stockDiscrepancies
        .map((p) => `${p.name} (Sistema: ${p.stock} pzs, Físico: ${stockConfirmations[p.id].physicalStock} pzs)`)
        .join(', ');
      stockNotesPart = ` | Discrepancias en Arqueo Físico de Stock: ${discList}`;
    }

    const reopenTags = (shift.notes || '')
      .split(' | ')
      .map((part) => part.trim())
      .filter((part) => part.includes('Reabierta'));
    const reopenSuffix = reopenTags.length > 0 ? ` | ${reopenTags.join(' | ')}` : '';

    const baseNotes = notes.trim()
      ? `${notes.trim()}${stockNotesPart}`
      : isUnbalanced
      ? `Descuadre no especificado${stockNotesPart}`
      : `Arqueo cuadrado, sin observaciones.${stockNotesPart}`;

    const finalNotes = `${baseNotes}${reopenSuffix}`;

    const closed: CashShift = {
      ...shift,
      status: 'Cerrada',
      closingTime: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      countedCash: round2(counted),
      expectedCash: expected,
      countedCard: round2(countedCardNum),
      expectedCard,
      cardDifference,
      cardReference: enabledPayments.card ? cardReference.trim() || undefined : undefined,
      countedQr: round2(countedQrNum),
      expectedQr,
      qrDifference,
      qrReference: enabledPayments.qr ? qrReference.trim() || undefined : undefined,
      difference: totalDifference,
      notes: finalNotes,
      denominationBreakdown: useManual ? undefined : denoms.filter((d) => d.quantity > 0),
    };
    try {
      await onCloseShift(closed);
      setClosedOk(true);
      setShowConfirmClose(false);
      setShowDeclaration(false);
      setClosingStep(1);
      setStockConfirmations({});
      setNotes('');
      setNotesError(false);
      setManualCount('');
      setCountedCard('');
      setCountedQr('');
      setCardReference('');
      setQrReference('');
      setDenoms(BS_DENOMINATIONS.map((d) => ({ ...d, quantity: 0 })));

      auditService.log(
        'CIERRE_CAJA',
        `Cierre de turno en ${closed.cashRegister} por ${currentUser.name}. Declarado: ${formatBs(totalCounted)} | Esperado: ${formatBs(totalExpected)} | Diferencia: ${formatBs(totalDifference)}. Stock verificado: ${confirmedStockCount}/${physicalProducts.length}. Notas: ${closed.notes}`,
        currentUser.name,
        'shift',
        closed.id
      );

      setTimeout(() => setClosedOk(false), 3000);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`No se pudo cerrar la caja en la base de datos: ${msg}`);
    }
  };

  const handleOpenShift = async (amount: number) => {
    const now = new Date();
    const fresh: CashShift = {
      id: `shift-${Date.now()}`,
      cashRegister: 'Caja Única',
      branch: 'Sucursal Cochabamba - Tiquipaya',
      cashier: currentUser?.name || 'Personal Dulzzi',
      cashierId: currentUser?.id || 'u_admin',
      date: getLocalDateString(now),
      openingTime: now.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      openingAmount: Math.max(0, amount),
      status: 'Abierta',
      movements: [
        {
          id: `m${Date.now()}`,
          time: now.toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
          type: 'Fondo inicial',
          movementKind: 'dinero',
          description: 'Fondo inicial de caja',
          amount: Math.max(0, amount),
          user: currentUser?.name || 'Personal Dulzzi',
        },
      ],
    };
    try {
      await onOpenShift(fresh);
      setShowOpenModal(false);
      setInspectingShift(null);
      setShowDeclaration(false);
      setClosingStep(1);
      setStockConfirmations({});
      setNotes('');
      setNotesError(false);
      setManualCount('');
      setCountedCard('');
      setCountedQr('');
      setCardReference('');
      setQrReference('');
      setDenoms(BS_DENOMINATIONS.map((d) => ({ ...d, quantity: 0 })));

      auditService.log(
        'APERTURA_CAJA',
        `Apertura de turno en ${fresh.cashRegister} por ${fresh.cashier} con fondo inicial de ${formatBs(fresh.openingAmount)}.`,
        fresh.cashier,
        'shift',
        fresh.id
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      alert(`No se pudo abrir la caja: ${msg}`);
    }
  };

  const handleConfirmReopen = async () => {
    if (!reopenTargetShift || !reopenReason.trim() || !onReopenShift) return;
    if (isShiftOpen && shift && shift.id !== reopenTargetShift.id) {
      alert(
        `Operación rechazada: Ya existe una caja abierta actualmente (${shift.cashRegister}, cajero: ${shift.cashier}).\n\nDebes arquear y cerrar la caja activa antes de poder reabrir un turno anterior.`
      );
      return;
    }
    setIsReopening(true);
    try {
      await onReopenShift(reopenTargetShift.id, reopenReason.trim());
      setReopenTargetShift(null);
      setReopenReason('');
      setInspectingShift(null);
      setActiveTab('current');
    } finally {
      setIsReopening(false);
    }
  };

  const handleConfirmCancelSale = async () => {
    if (!cancellingTx || !cancelReason.trim() || !onCancelSale) return;
    setIsCancelling(true);
    try {
      await onCancelSale(cancellingTx.id, cancelReason.trim());
      setCancellingTx(null);
      setCancelReason('');
    } finally {
      setIsCancelling(false);
    }
  };

  const handleConfirmEditSale = async () => {
    if (!editingTx || !editReason.trim() || !onUpdateSale) return;
    setIsEditing(true);
    try {
      await onUpdateSale(
        editingTx.id,
        {
          paymentMethod: editMethod,
          paymentReference: editReference.trim() || undefined,
        },
        editReason.trim()
      );
      setEditingTx(null);
      setEditReason('');
    } finally {
      setIsEditing(false);
    }
  };

  // Filtrado, paginación y agrupación por fecha para historial
  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return history.filter((s) => {
      const matchDate = !historyDateFilter || s.date === historyDateFilter;
      const matchSearch =
        !q ||
        s.cashier.toLowerCase().includes(q) ||
        s.date.includes(q) ||
        (s.notes && s.notes.toLowerCase().includes(q));
      return matchDate && matchSearch;
    });
  }, [history, historyDateFilter, historySearch]);

  const totalHistoryPages = Math.max(1, Math.ceil(filteredHistory.length / historyPerPage));
  const safeHistoryPage = Math.min(historyPage, totalHistoryPages);

  const pagedHistory = useMemo(() => {
    const start = (safeHistoryPage - 1) * historyPerPage;
    return filteredHistory.slice(start, start + historyPerPage);
  }, [filteredHistory, safeHistoryPage]);

  const groupedPagedHistory = useMemo(() => {
    const groups: { date: string; shifts: CashShift[] }[] = [];
    const map = new Map<string, CashShift[]>();
    for (const s of pagedHistory) {
      const key = s.date || 'Sin fecha';
      let list = map.get(key);
      if (!list) {
        list = [];
        map.set(key, list);
        groups.push({ date: key, shifts: list });
      }
      list.push(s);
    }
    return groups;
  }, [pagedHistory]);

  // Paginación para auditoría
  const totalAuditPages = Math.max(1, Math.ceil(auditLogs.length / auditPerPage));
  const pagedAuditLogs = useMemo(() => {
    const start = (auditPage - 1) * auditPerPage;
    return auditLogs.slice(start, start + auditPerPage);
  }, [auditLogs, auditPage]);

  // ─────────────────────────────────────────────────────────────────────────────
  // RENDER PANTALLA COMPLETA DE INSPECCIÓN Y GESTIÓN DE TURNO
  // ─────────────────────────────────────────────────────────────────────────────
  if (inspectingShift) {
    const isShiftActive = shift?.id === inspectingShift.id && shift?.status === 'Abierta';
    const shiftTransactions = transactions.filter((t) => t.shiftId === inspectingShift.id);

    return (
      <ShiftFullScreenManager
        shift={inspectingShift}
        isCurrentActive={isShiftActive}
        transactions={shiftTransactions}
        currentUser={currentUser}
        isAdmin={isAdmin}
        onBack={() => setInspectingShift(null)}
        onReopenClick={(s) => {
          if (isShiftOpen) {
            alert(
              `No es posible reabrir una caja anterior mientras haya un turno abierto (${shift?.cashRegister}, cajero: ${shift?.cashier}).\n\nPrimero debes arquear y cerrar la caja activa.`
            );
            return;
          }
          setReopenTargetShift(s);
        }}
        onCancelSaleClick={(t) => setCancellingTx(t)}
        onEditSaleClick={(t) => {
          setEditingTx(t);
          setEditMethod(t.paymentMethod);
          setEditReference(t.paymentReference || '');
          setEditReason('');
        }}
        onPrintTicket={(t) => printService.printReceipt(t)}
        onPrintShift={(s, txs) => printService.printShiftSummary(s, txs)}
      />
    );
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // VISTA PRINCIPAL DE ARQUEO DE CAJA
  // ─────────────────────────────────────────────────────────────────────────────
  return (
    <div className="h-full flex flex-col bg-[#faf7f5] overflow-hidden">
      {/* Barra de cabecera con pestañas principales */}
      <div className="bg-white border-b border-rose-100 px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
        <div>
          <div className="flex items-center gap-2">
            <Vault className="w-5 h-5 text-brand-500" />
            <h2 className="text-lg font-bold text-slate-800">Arqueo y Control de Cajas</h2>
            {shift && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                Caja abierta
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400">
            Sucursal Cochabamba - Tiquipaya · Visualiza y administra las ventas de la caja actual o inspecciona arqueos anteriores
          </p>
        </div>

        {/* Selector de pestañas */}
        <div className="flex bg-rose-50/60 p-1 rounded-2xl border border-rose-100/80 self-start sm:self-auto">
          <button
            onClick={() => setActiveTab('current')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'current'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            Arqueo & Ventas Actuales (Default)
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Historial de Arqueos ({history.length})
          </button>
          <button
            onClick={() => setActiveTab('audit')}
            className={`px-4 py-1.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
              activeTab === 'audit'
                ? 'bg-white text-brand-600 shadow-sm'
                : 'text-slate-600 hover:text-brand-600'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Auditoría de Cajas
          </button>
        </div>
      </div>

      {closedOk && (
        <div className="mx-6 mt-4 flex items-center gap-3 px-5 py-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 animate-fade-in shrink-0">
          <CheckCircle2 className="w-5 h-5 shrink-0" />
          <p className="text-xs font-semibold">Caja cerrada correctamente. El arqueo se archivó en el historial con auditoría completa.</p>
        </div>
      )}

      {/* ── CONTENIDO SEGÚN LA PESTAÑA ACTIVA ── */}
      <div className="flex-1 overflow-y-auto p-6">
        {/* PESTAÑA 1: ARQUEO & VENTAS ACTUALES (DEFAULT) */}
        {activeTab === 'current' && (
          <div>
            {!shift ? (
              <div className="bg-white rounded-3xl border border-rose-100 p-10 text-center max-w-xl mx-auto shadow-sm my-8">
                <div className="w-20 h-20 rounded-3xl bg-rose-50 flex items-center justify-center mx-auto mb-5 text-rose-400">
                  <Lock className="w-10 h-10" />
                </div>
                <h3 className="text-xl font-bold text-slate-800 mb-2">La Caja se encuentra actualmente cerrada</h3>
                <p className="text-sm text-slate-400 mb-6 max-w-md mx-auto">
                  Abre la caja con el fondo inicial en Bolivianos para comenzar a registrar ventas del día y controlar el arqueo.
                </p>
                <div className="flex justify-center gap-3">
                  <button
                    onClick={() => setShowOpenModal(true)}
                    className="px-6 py-3 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-bold text-sm shadow-md shadow-emerald-200 hover:from-emerald-600 hover:to-emerald-700 transition-all inline-flex items-center gap-2 cursor-pointer"
                  >
                    <LockOpen className="w-4 h-4" />
                    Abrir Caja Dulzzi
                  </button>
                  <button
                    onClick={() => setActiveTab('history')}
                    className="px-5 py-3 rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm transition-all inline-flex items-center gap-2 cursor-pointer"
                  >
                    <History className="w-4 h-4" />
                    Ver Arqueos Anteriores
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {/* Métricas del turno activo */}
                <div className={`grid grid-cols-2 gap-4 ${enabledPayments.card && enabledPayments.qr ? 'lg:grid-cols-5' : 'lg:grid-cols-4'}`}>
                  <div className="bg-white rounded-2xl border border-rose-100 p-4 flex items-center gap-3.5 shadow-sm">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                      <Vault className="w-6 h-6" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] text-slate-400 font-medium truncate">{shift.cashRegister} · {shift.branch}</p>
                      <p className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                        Turno Abierto · {shift.openingTime}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">Cajero: {shift.cashier}</p>
                    </div>
                  </div>
                  <SummaryCard label="Fondo inicial" value={formatBs(shift.openingAmount)} />
                  <SummaryCard label="Efectivo esperado" value={formatBs(expected)} highlight />
                  {enabledPayments.qr && <SummaryCard label="QR esperado" value={formatBs(totals.qr)} />}
                  {enabledPayments.card && <SummaryCard label="Tarjeta esperada" value={formatBs(totals.card)} />}
                </div>

                <div className="space-y-6">
                  {/* Contenedor Principal: VENTAS Y MOVIMIENTOS */}
                  <div className="w-full space-y-6">
                    <div className="bg-white rounded-2xl border border-rose-100 p-5 shadow-sm">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-100">
                        <div>
                          <div className="flex items-center gap-2">
                            <Receipt className="w-4 h-4 text-brand-500" />
                            <h3 className="text-base font-bold text-slate-800">
                              Ventas Realizadas en esta Caja ({currentShiftTransactions.length})
                            </h3>
                          </div>
                          <p className="text-xs text-slate-400">
                            Ventas registradas en el turno activo · Puedes anular o editar ventas directamente con auditoría
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowDeclaration(true);
                              setClosingStep(1);
                            }}
                            className="px-4 py-2.5 rounded-xl text-xs font-bold transition-all inline-flex items-center gap-2 cursor-pointer shadow-md bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 text-white hover:from-emerald-700 hover:to-teal-900 shadow-emerald-600/20"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Declarar Caja y Cerrar Turno
                          </button>
                          <button
                            onClick={() => setInspectingShift(shift)}
                            className="px-3.5 py-2.5 rounded-xl bg-rose-50 text-brand-600 hover:bg-rose-100 text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Pantalla Completa
                          </button>
                        </div>
                      </div>

                      {/* Tabla paginada de ventas de la caja actual */}
                      <ShiftSalesTable
                        transactions={currentShiftTransactions}
                        isShiftOpen={true}
                        onCancelClick={(t) => setCancellingTx(t)}
                        onEditClick={(t) => {
                          setEditingTx(t);
                          setEditMethod(t.paymentMethod);
                          setEditReference(t.paymentReference || '');
                          setEditReason('');
                        }}
                        onPrintClick={(t) => printService.printReceipt(t)}
                      />
                    </div>


                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* PESTAÑA 2: HISTORIAL DE ARQUEOS (AGRUPADO POR FECHA, CON BUSCADOR Y PAGINACIÓN) */}
        {activeTab === 'history' && (
          <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-slate-800">Historial de Turnos y Arqueos Cerrados</h3>
                <p className="text-xs text-slate-400">
                  Agrupados por fecha · Selecciona cualquier turno para abrir su <strong>pantalla completa</strong> de gestión
                </p>
              </div>
              <div className="text-xs text-slate-500 bg-rose-50/60 px-3 py-1.5 rounded-xl border border-rose-100 self-start sm:self-auto">
                Registrados: <strong className="text-slate-700">{filteredHistory.length}</strong>
                {filteredHistory.length !== history.length && ` de ${history.length}`} · Página {safeHistoryPage} de {totalHistoryPages}
              </div>
            </div>

            {/* Buscador por fecha y texto */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 focus-within:ring-2 focus-within:ring-brand-200">
                <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="text-xs font-semibold text-slate-500 whitespace-nowrap">Fecha:</span>
                <input
                  type="date"
                  value={historyDateFilter}
                  onChange={(e) => {
                    setHistoryDateFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="bg-transparent text-xs font-semibold text-slate-700 outline-none cursor-pointer"
                />
              </div>

              <div className="flex-1 flex items-center gap-2.5 px-3.5 py-2 rounded-2xl bg-slate-50 border border-slate-200 focus-within:ring-2 focus-within:ring-brand-200">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Buscar por cajero o nota de arqueo..."
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="flex-1 bg-transparent text-xs text-slate-700 outline-none"
                />
              </div>

              {(historyDateFilter || historySearch) && (
                <button
                  type="button"
                  onClick={() => {
                    setHistoryDateFilter('');
                    setHistorySearch('');
                    setHistoryPage(1);
                  }}
                  className="px-3.5 py-2 rounded-2xl bg-rose-50 hover:bg-rose-100 text-brand-600 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                  Limpiar filtros
                </button>
              )}
            </div>

            {filteredHistory.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-sm">
                <Vault className="w-12 h-12 mx-auto text-slate-300 mb-2" />
                <p className="font-semibold text-slate-600">
                  {history.length === 0
                    ? 'Aún no hay arqueos cerrados en el historial.'
                    : 'No hay cajas que coincidan con el filtro seleccionado.'}
                </p>
                <p className="text-xs">
                  {history.length === 0
                    ? 'Los turnos cerrados aparecerán aquí para revisión y auditoría.'
                    : 'Prueba seleccionando otra fecha o limpiando los filtros.'}
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-6">
                  {groupedPagedHistory.map((group) => {
                    const dayShiftsTotal = filteredHistory.filter((s) => s.date === group.date).length;
                    const dayCashCounted = group.shifts.reduce((sum, s) => sum + (s.countedCash ?? 0), 0);

                    return (
                      <div key={group.date} className="space-y-3">
                        {/* Cabecera de grupo por día */}
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-rose-50/70 border border-rose-100">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-brand-500" />
                            <span className="text-sm font-bold text-slate-800">{group.date}</span>
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-white text-brand-600 border border-rose-200">
                              {dayShiftsTotal} {dayShiftsTotal === 1 ? 'caja' : 'cajas'}
                            </span>
                          </div>
                          <span className="text-xs font-semibold text-slate-600">
                            Efectivo contado (en esta página):{' '}
                            <strong className="text-slate-800">{formatBs(dayCashCounted)}</strong>
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {group.shifts.map((s) => {
                            const shiftTxs = transactions.filter((t) => t.shiftId === s.id);
                            const salesCount = shiftTxs.length;
                            const totalDiff = s.difference ?? 0;

                            return (
                              <div
                                key={s.id}
                                className="rounded-2xl border border-slate-200 hover:border-brand-300 p-4 bg-white hover:shadow-md transition-all flex flex-col justify-between group"
                              >
                                <div>
                                  <div className="flex items-center justify-between gap-2 mb-2">
                                    <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                                      {s.openingTime} → {s.closingTime || '—'}
                                    </span>
                                    <span
                                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                                        totalDiff === 0
                                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                          : totalDiff > 0
                                          ? 'bg-sky-50 text-sky-700 border border-sky-200'
                                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                                      }`}
                                    >
                                      {totalDiff > 0 ? '+' : ''}{formatBs(totalDiff)}
                                    </span>
                                  </div>

                                  <div className="space-y-1 text-xs text-slate-500 mb-3">
                                    <div className="flex justify-between">
                                      <span>Cajero:</span>
                                      <span className="font-semibold text-slate-700">{s.cashier}</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>Ventas de esta caja:</span>
                                      <span className="font-bold text-brand-600">{salesCount} ventas</span>
                                    </div>
                                    <div className="flex justify-between">
                                      <span>Efectivo contado:</span>
                                      <span className="font-semibold text-slate-700">{formatBs(s.countedCash ?? 0)}</span>
                                    </div>
                                  </div>

                                  {s.notes && (
                                    <p className="text-[11px] text-slate-500 bg-slate-50 p-2 rounded-xl line-clamp-2 italic mb-3">
                                      "{s.notes}"
                                    </p>
                                  )}
                                </div>

                                <div className="flex gap-2 pt-2 border-t border-slate-100">
                                  <button
                                    type="button"
                                    onClick={() => setInspectingShift(s)}
                                    className="flex-1 py-2 px-3 rounded-xl bg-gradient-to-r from-brand-500 to-accent-500 text-white font-bold text-xs hover:from-brand-600 hover:to-accent-600 transition-all flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                    Gestionar Ventas (Pantalla Completa)
                                  </button>
                                  {isAdmin && (
                                    <button
                                      type="button"
                                      title={
                                        isShiftOpen
                                          ? 'No es posible reabrir una caja anterior mientras haya un turno abierto'
                                          : 'Reabrir caja para correcciones de ventas'
                                      }
                                      onClick={() => {
                                        if (isShiftOpen) {
                                          alert(
                                            `No puedes reabrir esta caja anterior porque actualmente existe una caja abierta (${shift?.cashRegister}, cajero: ${shift?.cashier}).\n\nDebes arquear y cerrar la caja actual antes de reabrir un turno previo.`
                                          );
                                          return;
                                        }
                                        setReopenTargetShift(s);
                                      }}
                                      className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                                        isShiftOpen
                                          ? 'bg-slate-100 text-slate-400 border-slate-200'
                                          : 'bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200'
                                      }`}
                                    >
                                      <LockOpen className="w-4 h-4" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Controles de paginación para Historial */}
                {totalHistoryPages > 1 && (
                  <div className="flex items-center justify-between pt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">
                      Mostrando {pagedHistory.length} de {filteredHistory.length} arqueos cerrados
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                        disabled={safeHistoryPage === 1}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 font-semibold text-slate-700"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                      </button>
                      <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-brand-600 font-bold border border-rose-100">
                        {safeHistoryPage} / {totalHistoryPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                        disabled={safeHistoryPage === totalHistoryPages}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 font-semibold text-slate-700"
                      >
                        Siguiente <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* PESTAÑA 3: AUDITORÍA DE CAJAS (CON PAGINACIÓN) */}
        {activeTab === 'audit' && (
          <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-base font-bold text-slate-800">
                    Historial de Auditoría de Cajas y Operaciones
                  </h3>
                </div>
                <p className="text-xs text-slate-400">
                  Registro inviolable de aperturas, cierres, reaperturas de caja, retiros de producto y cancelaciones
                </p>
              </div>
              <button
                type="button"
                onClick={fetchAuditLogs}
                disabled={auditLoading}
                className="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditLoading ? 'animate-spin' : ''}`} />
                Actualizar Registros
              </button>
            </div>

            {auditLogs.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs">
                No hay eventos de auditoría registrados aún.
              </div>
            ) : (
              <>
                <div className="space-y-2.5">
                  {pagedAuditLogs.map((log) => {
                    const isReopen = log.action === 'REAPERTURA_CAJA';
                    const isClose = log.action === 'CIERRE_CAJA';
                    const isOpen = log.action === 'APERTURA_CAJA';
                    const isCancel = log.action === 'VENTA_CANCELADA';
                    const isEdit = log.action === 'MODIFICACION_VENTA';
                    const isProd = log.action === 'RETIRO_PRODUCTO';

                    return (
                      <div
                        key={log.id}
                        className="p-3 rounded-2xl bg-slate-50 border border-slate-100 flex items-start gap-3 text-xs"
                      >
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            isReopen
                              ? 'bg-amber-100 text-amber-700'
                              : isClose
                              ? 'bg-slate-200 text-slate-700'
                              : isOpen
                              ? 'bg-emerald-100 text-emerald-700'
                              : isCancel
                              ? 'bg-rose-100 text-rose-700'
                              : isProd
                              ? 'bg-purple-100 text-purple-700'
                              : 'bg-sky-100 text-sky-700'
                          }`}
                        >
                          {isReopen && <LockOpen className="w-4 h-4" />}
                          {isClose && <Lock className="w-4 h-4" />}
                          {isOpen && <CheckCircle2 className="w-4 h-4" />}
                          {isCancel && <Ban className="w-4 h-4" />}
                          {isEdit && <Edit3 className="w-4 h-4" />}
                          {isProd && <PackageMinus className="w-4 h-4" />}
                          {!isReopen && !isClose && !isOpen && !isCancel && !isEdit && !isProd && <FileText className="w-4 h-4" />}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-bold text-slate-800 flex items-center gap-1.5">
                              <span className="px-2 py-0.5 rounded text-[10px] uppercase font-bold bg-white border border-slate-200">
                                {log.action}
                              </span>
                              <span className="text-slate-500 font-normal">por</span>
                              <span className="text-slate-700 font-semibold">{log.user}</span>
                            </span>
                            <span className="text-[11px] text-slate-400 flex items-center gap-1 shrink-0">
                              <Clock className="w-3 h-3" />
                              {log.timestamp}
                            </span>
                          </div>
                          <p className="text-slate-600 leading-relaxed">{log.details}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Controles de paginación para Auditoría */}
                {totalAuditPages > 1 && (
                  <div className="flex items-center justify-between pt-4 border-t border-slate-100 text-xs">
                    <span className="text-slate-500">
                      Mostrando {pagedAuditLogs.length} de {auditLogs.length} eventos registrados
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                        disabled={auditPage === 1}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 font-semibold text-slate-700"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" /> Anterior
                      </button>
                      <span className="px-3 py-1.5 rounded-xl bg-rose-50 text-brand-600 font-bold border border-rose-100">
                        {auditPage} / {totalAuditPages}
                      </span>
                      <button
                        type="button"
                        onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                        disabled={auditPage === totalAuditPages}
                        className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 font-semibold text-slate-700"
                      >
                        Siguiente <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* ── MODALES COMPLEMENTARIOS ── */}

      {/* 0. Declaración de Stock Físico y Cierre de Turno (Ventana Completa) */}
      {showDeclaration && shift && (
        <div className="fixed inset-0 z-50 bg-slate-100 flex flex-col overflow-hidden animate-fade-in text-slate-800">
          {/* Header Edge-to-Edge */}
          <header className="bg-white border-b border-slate-200 px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4 shrink-0 shadow-sm">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 to-brand-600 text-white flex items-center justify-center shadow-md shadow-brand-500/20 shrink-0">
                  <Vault className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-black text-slate-900 tracking-tight">
                      Declaración y Arqueo para Cierre de Turno
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Turno Activo
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {shift.cashRegister} · {shift.branch} · Cajero: <strong className="text-slate-700">{shift.cashier}</strong> · Abierta a las {shift.openingTime}
                  </p>
                </div>
              </div>

              {/* Step indicator */}
              <div className="flex items-center gap-2 bg-slate-100 p-1.5 rounded-2xl border border-slate-200 self-start md:self-center">
                <button
                  type="button"
                  onClick={() => setClosingStep(1)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                    closingStep === 1
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                      closingStep === 1 ? 'bg-brand-500 text-white' : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    1
                  </div>
                  <span>1. Conteo de Stock Físico</span>
                  {allStockConfirmed && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                </button>

                <ArrowRight className="w-3.5 h-3.5 text-slate-400" />

                <button
                  type="button"
                  onClick={() => {
                    if (!allStockConfirmed) {
                      handleConfirmAllStock();
                    }
                    setClosingStep(2);
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                    closingStep === 2
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black ${
                      closingStep === 2 ? 'bg-brand-500 text-white' : 'bg-slate-300 text-slate-700'
                    }`}
                  >
                    2
                  </div>
                  <span>2. Declaración de Pagos y Cierre</span>
                </button>
              </div>

              {/* Botón Salir */}
              <button
                type="button"
                onClick={() => setShowDeclaration(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors flex items-center gap-1.5 self-start md:self-center cursor-pointer border border-slate-200"
              >
                <X className="w-4 h-4 text-slate-500" />
                <span>Volver al POS / Salir</span>
              </button>
            </header>

            {/* Contenido principal según paso */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6">
              {closingStep === 1 ? (
                /* PASO 1: CONTEO Y CONFIRMACIÓN DE STOCK FÍSICO */
                <div className="space-y-4 max-w-7xl mx-auto">
                  {/* Banner instructivo */}
                  <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                        <Boxes className="w-5 h-5 text-brand-600" />
                        Paso 1: Verificación de Stock Físico en Tienda
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 max-w-2xl">
                        Verifica las existencias reales en los mostradores y estantes antes de cerrar el turno de caja. Si las cantidades coinciden con el sistema, pulsa <strong>"Confirmar Todo el Stock Físico"</strong> para avanzar más rápido.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <div className="px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-xs font-bold text-slate-700 flex items-center gap-2">
                        <PackageCheck className="w-4 h-4 text-emerald-600" />
                        <span>
                          {confirmedStockCount} de {physicalProducts.length} confirmados
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={handleConfirmAllStock}
                        className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-200 transition-all flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Confirmar Todo el Stock Físico
                      </button>
                    </div>
                  </div>

                  {/* Buscador de productos */}
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={stockSearch}
                      onChange={(e) => setStockSearch(e.target.value)}
                      placeholder="Buscar por nombre o SKU..."
                      className="w-full pl-10 pr-10 py-2.5 rounded-2xl bg-white border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-brand-400 shadow-sm"
                    />
                    {stockSearch && (
                      <button
                        type="button"
                        onClick={() => setStockSearch('')}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Categorías idénticas al POS */}
                  <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                    <button
                      type="button"
                      onClick={() => setStockCategory('Todas')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        stockCategory === 'Todas'
                          ? 'bg-slate-900 text-white shadow-md'
                          : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                      }`}
                    >
                      Todas
                    </button>
                    {physicalCategories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setStockCategory(cat)}
                        className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                          stockCategory === cat
                            ? 'bg-slate-900 text-white shadow-md'
                            : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {/* Cuadrícula de productos con estilo idéntico al POS */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-3 pb-6">
                    {filteredStockProducts.map((p) => {
                      const conf = stockConfirmations[p.id] || { confirmed: false, physicalStock: p.stock };
                      const diff = conf.physicalStock - p.stock;
                      const isConfirmed = conf.confirmed;

                      return (
                        <div
                          key={p.id}
                          className={`relative bg-white rounded-2xl border p-3 flex flex-col justify-between transition-all duration-200 shadow-sm ${
                            isConfirmed
                              ? diff === 0
                                ? 'border-emerald-300 ring-2 ring-emerald-200'
                                : 'border-amber-400 ring-2 ring-amber-200'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {/* Categoría chip */}
                          <span
                            className={`absolute top-2.5 right-2.5 text-[9px] font-bold px-2 py-0.5 rounded-full border ${
                              CATEGORY_COLORS[p.category] || 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {p.category}
                          </span>

                          {/* Visual con emoji */}
                          <div
                            className={`w-full aspect-square rounded-xl ${
                              p.color || 'bg-slate-50'
                            } flex items-center justify-center mb-2.5 relative overflow-hidden mt-3`}
                          >
                            <span className="text-4xl">{p.emoji || '🍬'}</span>
                            {isConfirmed && (
                              <div className="absolute top-1.5 left-1.5 bg-white/95 backdrop-blur-xs rounded-full p-1 shadow-sm">
                                <CheckCircle2
                                  className={`w-3.5 h-3.5 ${diff === 0 ? 'text-emerald-600' : 'text-amber-600'}`}
                                />
                              </div>
                            )}
                          </div>

                          {/* Info producto */}
                          <div className="min-w-0 mb-3">
                            <h4 className="text-xs font-bold text-slate-900 truncate" title={p.name}>
                              {p.name}
                            </h4>
                            <p className="text-[10px] text-slate-400 mt-0.5">SKU: {p.sku || 'N/A'}</p>
                            <div className="mt-1.5 flex items-center justify-between text-xs">
                              <span className="text-[11px] text-slate-500">Stock Sistema:</span>
                              <span className="font-extrabold text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">
                                {p.stock} pzs
                              </span>
                            </div>
                          </div>

                          {/* Conteo físico y confirmación */}
                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] font-semibold text-slate-500">Físico:</span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePhysicalQty(p, conf.physicalStock - 1)}
                                  className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  value={conf.physicalStock}
                                  onChange={(e) => handleUpdatePhysicalQty(p, parseInt(e.target.value) || 0)}
                                  className="w-12 text-center text-xs font-black py-0.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-brand-400"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleUpdatePhysicalQty(p, conf.physicalStock + 1)}
                                  className="w-6 h-6 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center justify-center cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                            </div>

                            {diff !== 0 && (
                              <p
                                className={`text-[10px] font-bold text-center py-0.5 rounded ${
                                  diff > 0 ? 'bg-sky-50 text-sky-700' : 'bg-rose-50 text-rose-700'
                                }`}
                              >
                                {diff > 0 ? `Sobrante: +${diff} pzs` : `Faltante: ${diff} pzs`}
                              </p>
                            )}

                            <button
                              type="button"
                              onClick={() => handleToggleStockConfirm(p)}
                              className={`w-full py-1.5 px-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                                isConfirmed
                                  ? diff === 0
                                    ? 'bg-emerald-500 text-white shadow-xs'
                                    : 'bg-amber-500 text-white shadow-xs'
                                  : 'bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 border border-slate-200'
                              }`}
                            >
                              <Check className="w-3.5 h-3.5" />
                              {isConfirmed ? (diff === 0 ? 'Stock Conforme ✓' : 'Ajustado ✓') : 'Confirmar Stock'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* PASO 2: DECLARACIÓN DE MÉTODOS DE PAGO Y ARQUEO */
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-6 max-w-7xl mx-auto">
                  {/* Columna Izquierda: Efectivo, Tarjeta, QR */}
                  <div className="lg:col-span-7 space-y-4">
                    {/* 1. Efectivo en cajón */}
                    <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
                      <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                        <div className="flex items-center gap-2.5">
                          <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                            <Banknote className="w-5 h-5" />
                          </div>
                          <div>
                            <h4 className="font-bold text-sm text-slate-900">Efectivo en Cajón (Bolivianos)</h4>
                            <p className="text-xs text-slate-400">Billetes y monedas contados físicamente</p>
                          </div>
                        </div>
                        <span className="text-base font-black text-emerald-600">{formatBs(counted)}</span>
                      </div>

                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setUseManual(false)}
                          className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            !useManual
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Desglose por Corte / Billete
                        </button>
                        <button
                          type="button"
                          onClick={() => setUseManual(true)}
                          className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                            useManual
                              ? 'bg-slate-900 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                          }`}
                        >
                          Monto Total Directo
                        </button>
                      </div>

                      {!useManual ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
                          {denoms.map((d) => (
                            <div
                              key={d.value}
                              className="flex items-center gap-2 p-2 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                            >
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 w-16 text-center ${
                                  d.kind === 'Billete' ? 'bg-emerald-100 text-emerald-700' : 'bg-sky-100 text-sky-700'
                                }`}
                              >
                                {d.label}
                              </span>
                              <div className="flex items-center gap-1 flex-1 justify-end">
                                <button
                                  type="button"
                                  onClick={() => setQty(d.value, d.quantity - 1)}
                                  className="w-6 h-6 rounded bg-white border border-slate-200 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer"
                                >
                                  -
                                </button>
                                <input
                                  type="number"
                                  min="0"
                                  value={d.quantity || ''}
                                  placeholder="0"
                                  onChange={(e) => setQty(d.value, parseInt(e.target.value) || 0)}
                                  className="w-12 text-center text-xs font-bold px-1 py-1 rounded bg-white border border-slate-200 outline-none focus:ring-1 focus:ring-brand-400"
                                />
                                <button
                                  type="button"
                                  onClick={() => setQty(d.value, d.quantity + 1)}
                                  className="w-6 h-6 rounded bg-white border border-slate-200 text-slate-600 font-bold hover:bg-slate-100 cursor-pointer"
                                >
                                  +
                                </button>
                              </div>
                              <span className="text-xs font-bold text-slate-700 w-16 text-right shrink-0">
                                {formatBs(d.value * d.quantity)}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200">
                          <Banknote className="w-5 h-5 text-slate-400" />
                          <input
                            type="number"
                            value={manualCount}
                            onChange={(e) => setManualCount(e.target.value)}
                            placeholder="0.00"
                            className="flex-1 bg-transparent text-lg font-bold text-slate-800 outline-none"
                          />
                          <span className="text-sm font-bold text-slate-500">BOB (Bs)</span>
                        </div>
                      )}

                      <MethodDiffRow expected={expected} counted={counted} diff={difference} />
                    </div>

                    {/* 2. Tarjeta / POS */}
                    {enabledPayments.card && (
                      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-2xl bg-sky-50 text-sky-600 flex items-center justify-center">
                              <CreditCard className="w-5 h-5" />
                            </div>
                            <div>
                              <h4 className="font-bold text-sm text-slate-900">Tarjeta / POS</h4>
                              <p className="text-xs text-slate-400">Total según cierre de lote o vouchers del POS</p>
                            </div>
                          </div>
                          <span className="text-base font-black text-sky-600">{formatBs(countedCardNum)}</span>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Monto reportado en POS (Bs)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={countedCard}
                            onChange={(e) => setCountedCard(e.target.value)}
                            placeholder="0.00"
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400"
                          />
                        </div>

                        <MethodDiffRow expected={expectedCard} counted={countedCardNum} diff={cardDifference} />
                      </div>
                    )}

                    {/* 3. QR / Transferencia */}
                    {enabledPayments.qr && (
                      <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3">
                        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                          <div className="flex items-center gap-2.5">
                            <div className="w-10 h-10 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center">
                              <QrCode className="w-5 h-5" />
                            </div>
                            <div>
                              <h4 className="font-bold text-sm text-slate-900">QR / Transferencia Bancaria</h4>
                              <p className="text-xs text-slate-400">Total según comprobantes recibidos en la app bancaria</p>
                            </div>
                          </div>
                          <span className="text-base font-black text-purple-600">{formatBs(countedQrNum)}</span>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-600 mb-1">Monto verificado en banco (Bs)</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={countedQr}
                            onChange={(e) => setCountedQr(e.target.value)}
                            placeholder="0.00"
                            className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400"
                          />
                        </div>

                        <MethodDiffRow expected={expectedQr} counted={countedQrNum} diff={qrDifference} />
                      </div>
                    )}
                  </div>

                  {/* Columna Derecha: Resumen Consolidado y Cierre */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="bg-white rounded-3xl border border-slate-200 p-5 shadow-sm space-y-3.5">
                      <h4 className="font-bold text-sm text-slate-900 pb-2 border-b border-slate-100 flex items-center justify-between">
                        <span>Resumen Consolidado de la Caja</span>
                        <span className="text-xs font-semibold text-slate-500">{shift.cashRegister}</span>
                      </h4>

                      <div className="space-y-2 text-xs">
                        <div className="flex justify-between text-slate-600">
                          <span>Fondo Inicial de Apertura:</span>
                          <span className="font-bold text-slate-800">{formatBs(shift.openingAmount)}</span>
                        </div>
                        <div className="flex justify-between text-slate-600">
                          <span>Ventas en Efectivo:</span>
                          <span className="font-bold text-slate-800">{formatBs(totals.cashSales)}</span>
                        </div>
                        {enabledPayments.card && (
                          <div className="flex justify-between text-slate-600">
                            <span>Ventas con Tarjeta:</span>
                            <span className="font-bold text-slate-800">{formatBs(totals.card)}</span>
                          </div>
                        )}
                        {enabledPayments.qr && (
                          <div className="flex justify-between text-slate-600">
                            <span>Ventas con QR / Transferencia:</span>
                            <span className="font-bold text-slate-800">{formatBs(totals.qr)}</span>
                          </div>
                        )}

                        <div className="border-t border-dashed border-slate-200 pt-2 flex justify-between text-slate-700">
                          <span className="font-semibold flex items-center gap-1">
                            <Coins className="w-3.5 h-3.5 text-slate-400" /> Total Esperado por Sistema:
                          </span>
                          <span className="font-black text-slate-900">{formatBs(totalExpected)}</span>
                        </div>

                        <div className="flex justify-between text-slate-700">
                          <span className="font-semibold flex items-center gap-1">
                            <Banknote className="w-3.5 h-3.5 text-slate-400" /> Total Físico Declarado:
                          </span>
                          <span className="font-black text-slate-900">{formatBs(totalCounted)}</span>
                        </div>

                        {/* Caja Cuadrada / Faltante / Sobrante */}
                        <div
                          className={`p-3 rounded-2xl border font-bold flex items-center justify-between ${
                            totalDifference === 0
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                              : totalDifference > 0
                              ? 'bg-sky-50 border-sky-200 text-sky-800'
                              : 'bg-rose-50 border-rose-200 text-rose-800'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {totalDifference === 0 ? (
                              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                            ) : (
                              <AlertTriangle className="w-5 h-5 text-rose-600" />
                            )}
                            <div>
                              <p className="text-xs uppercase tracking-wider">
                                {totalDifference === 0
                                  ? 'Arqueo Cuadrado'
                                  : totalDifference > 0
                                  ? 'Sobrante en Caja'
                                  : 'Faltante en Caja'}
                              </p>
                              <p className="text-[10px] font-normal opacity-80">
                                {totalDifference === 0
                                  ? 'Los montos coinciden exactamente'
                                  : 'Existe descuadre respecto al sistema'}
                              </p>
                            </div>
                          </div>
                          <span className="text-base font-black">
                            {totalDifference > 0 ? '+' : ''}
                            {formatBs(totalDifference)}
                          </span>
                        </div>
                      </div>

                      {/* Stock verificado chip */}
                      <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 text-xs space-y-1">
                        <div className="flex items-center justify-between font-bold text-slate-800">
                          <span className="flex items-center gap-1.5">
                            <PackageCheck className="w-4 h-4 text-brand-600" />
                            Inventario Físico (Paso 1):
                          </span>
                          <span className="text-brand-600">
                            {confirmedStockCount}/{physicalProducts.length} productos
                          </span>
                        </div>
                        {stockDiscrepancies.length > 0 ? (
                          <div className="pt-1">
                            <p className="text-[11px] font-semibold text-amber-700">
                              ⚠️ {stockDiscrepancies.length} producto(s) con diferencia física:
                            </p>
                            <ul className="text-[10px] text-slate-600 list-disc list-inside mt-0.5 space-y-0.5">
                              {stockDiscrepancies.map((p) => (
                                <li key={p.id}>
                                  {p.name}: Sistema {p.stock} vs Físico {stockConfirmations[p.id].physicalStock} pzs
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : (
                          <p className="text-[10px] text-emerald-700 font-semibold">
                            ✓ Todo el stock físico verificado coincide con el sistema.
                          </p>
                        )}
                      </div>

                      {/* Observaciones obligatorias si descuadrado */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label
                            className={`block text-xs font-bold ${
                              isUnbalanced ? 'text-rose-700' : 'text-slate-700'
                            }`}
                          >
                            Observaciones del Arqueo {isUnbalanced ? '* (Obligatorio por descuadre)' : '(Opcional)'}
                          </label>
                        </div>
                        <textarea
                          value={notes}
                          onChange={(e) => {
                            setNotes(e.target.value);
                            if (e.target.value.trim()) setNotesError(false);
                          }}
                          placeholder={
                            isUnbalanced
                              ? '⚠️ Explica obligatoriamente el motivo del faltante o sobrante de dinero...'
                              : 'Ej: Arqueo conforme, sin observaciones...'
                          }
                          rows={3}
                          className={`w-full px-3 py-2 rounded-2xl bg-slate-50 border text-xs text-slate-700 outline-none resize-none transition-all ${
                            notesError && isUnbalanced
                              ? 'border-rose-400 ring-2 ring-rose-200 bg-rose-50/20'
                              : 'border-slate-200 focus:ring-1 focus:ring-brand-400'
                          }`}
                        />
                        {notesError && isUnbalanced && (
                          <p className="text-[11px] text-rose-600 font-semibold mt-1 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            La caja no cuadra. Ingresa una justificación para poder cerrarla.
                          </p>
                        )}
                      </div>

                      {/* Botón de Cierre */}
                      <button
                        type="button"
                        onClick={handleTryCloseShift}
                        className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 hover:from-emerald-700 hover:to-teal-900 text-white font-black text-sm shadow-lg shadow-emerald-700/30 transition-all flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Lock className="w-4 h-4" />
                        Finalizar Turno · Declara {formatBs(totalCounted)}
                      </button>
                      <p className="text-[10px] text-slate-400 text-center">
                        El cierre archivará este arqueo con registro de fecha, usuario y auditoría inmutable.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Footer de Navegación Edge-to-Edge */}
            <footer className="bg-white border-t border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 shrink-0 shadow-sm">
              {closingStep === 1 ? (
                <>
                  <button
                    type="button"
                    onClick={() => setShowDeclaration(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors cursor-pointer"
                  >
                    Cancelar Cierre
                  </button>

                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 font-medium hidden sm:inline">
                      {allStockConfirmed
                        ? '✓ Todos los productos han sido verificados'
                        : `${confirmedStockCount} de ${physicalProducts.length} productos verificados`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!allStockConfirmed) {
                          handleConfirmAllStock();
                        }
                        setClosingStep(2);
                      }}
                      className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all flex items-center gap-2 cursor-pointer"
                    >
                      <span>Continuar a Declaración de Pagos</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setClosingStep(1)}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-colors flex items-center gap-2 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Volver a Revisar Stock (Paso 1)</span>
                  </button>

                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleTryCloseShift}
                      className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-200 transition-all flex items-center gap-2 cursor-pointer"
                    >
                      <Lock className="w-4 h-4" />
                      <span>Confirmar y Cerrar Caja Definitivamente</span>
                    </button>
                  </div>
                </>
              )}
            </footer>
        </div>
      )}
      {showMovementModal && (
        <MovementModal
          type={showMovementModal}
          products={products}
          onClose={() => setShowMovementModal(null)}
          onConfirmMoney={addMovement}
          onConfirmProduct={addProductWithdrawal}
        />
      )}

      {/* 2. Modal Apertura de Caja */}
      {showOpenModal && (
        <OpenShiftModal onClose={() => setShowOpenModal(false)} onOpen={handleOpenShift} />
      )}

      {/* 3. Modal Confirmación de Cierre */}
      {showConfirmClose && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm animate-fade-in p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in p-6 border border-slate-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-800">¿Cerrar el turno de caja actual?</h3>
                <p className="text-xs text-slate-500">Se consolidará el arqueo de la sucursal.</p>
              </div>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 mb-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Efectivo contado:</span>
                <span className="font-bold text-slate-800">{formatBs(counted)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Total esperado:</span>
                <span className="font-bold text-slate-800">{formatBs(totalExpected)}</span>
              </div>
              <div className="flex justify-between text-slate-600 border-t border-slate-200 pt-2">
                <span>Diferencia del arqueo:</span>
                <span className={`font-bold ${totalDifference === 0 ? 'text-emerald-600' : totalDifference > 0 ? 'text-sky-600' : 'text-rose-600'}`}>
                  {totalDifference > 0 ? '+' : ''}{formatBs(totalDifference)} ({totalDifference === 0 ? 'Cuadrado' : totalDifference > 0 ? 'Sobrante' : 'Faltante'})
                </span>
              </div>
            </div>

            {isUnbalanced && (
              <div className="bg-rose-50 rounded-2xl p-3 border border-rose-200 text-xs text-rose-800 mb-4">
                <p className="font-bold">Justificación obligatoria registrada:</p>
                <p className="italic mt-0.5">"{notes}"</p>
              </div>
            )}

            <p className="text-xs text-slate-500 mb-5 leading-relaxed">
              ⚠️ Una vez cerrada la caja, las ventas quedarán bloqueadas. Como administrador podrás reabrirla desde el historial si requieres realizar ajustes con auditoría.
            </p>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setShowConfirmClose(false)}
                className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
              >
                Volver a revisar
              </button>
              <button
                type="button"
                onClick={handleCloseShift}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-700 hover:to-emerald-800 text-white font-bold text-xs shadow-md transition-all cursor-pointer"
              >
                Sí, Cerrar Caja
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. Modal Reabrir Caja (Modo Admin) */}
      {reopenTargetShift && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm animate-fade-in p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in p-6 border border-rose-100">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <LockOpen className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">Reabrir Caja Cerrada (Auditoría)</h3>
                <p className="text-xs text-slate-500">Turno {reopenTargetShift.date} · {reopenTargetShift.cashier}</p>
              </div>
            </div>

            <div className="bg-amber-50 rounded-2xl p-3.5 border border-amber-200 mb-4 text-xs text-amber-800">
              <p className="font-semibold mb-1">🔓 Acción administrativa especial</p>
              <p className="text-[11px] leading-relaxed">
                Al reabrir esta caja, podrás editar métodos de pago o anular ventas equivocadas (devolviendo el stock e importe). Todo quedará asentado en el historial de auditoría del administrador.
              </p>
            </div>

            {isShiftOpen && (
              <div className="bg-rose-50 rounded-2xl p-3.5 border border-rose-200 mb-4 text-xs text-rose-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Existe una caja abierta actualmente ({shift?.cashRegister})</p>
                  <p className="text-[11px] mt-0.5">
                    No puedes reabrir esta caja anterior hasta que el turno activo actual sea cerrado.
                  </p>
                </div>
              </div>
            )}

            <div className="mb-5">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Motivo de la reapertura (Obligatorio) *
              </label>
              <textarea
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Ej: Corregir venta duplicada de gomitas por error de cobro..."
                rows={3}
                disabled={isShiftOpen}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-brand-200 resize-none disabled:opacity-50"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setReopenTargetShift(null);
                  setReopenReason('');
                }}
                disabled={isReopening}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReopen}
                disabled={!reopenReason.trim() || isReopening || isShiftOpen}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 text-white font-bold text-xs shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isReopening ? 'Reabriendo...' : 'Confirmar Reapertura'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Modal Anular / Cancelar Venta */}
      {cancellingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm animate-fade-in p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in p-6 border border-slate-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Ban className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">Anular Venta Ticket #{cancellingTx.ticketNumber}</h3>
                <p className="text-xs text-slate-500">Monto total: <strong>{formatBs(cancellingTx.total)}</strong> ({cancellingTx.paymentMethod})</p>
              </div>
            </div>

            <div className="bg-rose-50 rounded-2xl p-3.5 border border-rose-200 mb-4 text-xs text-rose-800 space-y-1">
              <p className="font-semibold">⚠️ Efectos de la anulación:</p>
              <ul className="list-disc list-inside text-[11px] space-y-0.5">
                <li>El stock de los productos vendidos se restaurará automáticamente al inventario.</li>
                <li>Si fue en efectivo, se restará del saldo esperado de la caja.</li>
                <li>La venta no se elimina: se marca como "Cancelada" para auditoría.</li>
              </ul>
            </div>

            <div className="mb-5">
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Motivo de la anulación (Obligatorio) *
              </label>
              <input
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ej: Cliente canceló el pedido / Cobro duplicado"
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setCancellingTx(null);
                  setCancelReason('');
                }}
                disabled={isCancelling}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Volver
              </button>
              <button
                type="button"
                onClick={handleConfirmCancelSale}
                disabled={!cancelReason.trim() || isCancelling}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-700 text-white font-bold text-xs shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isCancelling ? 'Anulando...' : 'Confirmar Anulación'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Modal Editar Método de Pago / Referencia */}
      {editingTx && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm animate-fade-in p-4">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in p-6 border border-slate-200">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                <Edit3 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">Editar Venta Ticket #{editingTx.ticketNumber}</h3>
                <p className="text-xs text-slate-500">Monto: <strong>{formatBs(editingTx.total)}</strong></p>
              </div>
            </div>

            <div className="space-y-3.5 mb-5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Método de Pago</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['Efectivo', 'QR/Transferencia', 'Tarjeta'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setEditMethod(m)}
                      className={`py-2 px-2 rounded-xl text-xs font-bold transition-all border cursor-pointer ${
                        editMethod === m
                          ? 'bg-brand-500 text-white border-brand-500 shadow-sm'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {m === 'QR/Transferencia' ? 'QR' : m}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Referencia / N° Comprobante</label>
                <input
                  type="text"
                  value={editReference}
                  onChange={(e) => setEditReference(e.target.value)}
                  placeholder="Ej: Lote 123 / QR BCP"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 outline-none focus:ring-1 focus:ring-brand-400"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Justificación del cambio (Auditoría) *</label>
                <input
                  type="text"
                  value={editReason}
                  onChange={(e) => setEditReason(e.target.value)}
                  placeholder="Ej: Se cobró por QR pero el cajero marcó Efectivo por error"
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 outline-none focus:ring-1 focus:ring-brand-400"
                />
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setEditReason('');
                }}
                disabled={isEditing}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmEditSale}
                disabled={!editReason.trim() || isEditing}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-sky-600 to-sky-700 hover:from-sky-700 text-white font-bold text-xs shadow-md disabled:opacity-50 cursor-pointer"
              >
                {isEditing ? 'Guardando...' : 'Guardar Cambio'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTE DE PANTALLA COMPLETA: INSPECCIÓN Y GESTIÓN DE VENTAS DEL TURNO
// ─────────────────────────────────────────────────────────────────────────────
function ShiftFullScreenManager({
  shift,
  isCurrentActive,
  transactions,
  currentUser,
  isAdmin,
  onBack,
  onReopenClick,
  onCancelSaleClick,
  onEditSaleClick,
  onPrintTicket,
  onPrintShift,
}: {
  shift: CashShift;
  isCurrentActive: boolean;
  transactions: Transaction[];
  currentUser: User;
  isAdmin: boolean;
  onBack: () => void;
  onReopenClick: (s: CashShift) => void;
  onCancelSaleClick: (t: Transaction) => void;
  onEditSaleClick: (t: Transaction) => void;
  onPrintTicket: (t: Transaction) => void;
  onPrintShift: (s: CashShift, txs: Transaction[]) => void;
}) {
  const [subTab, setSubTab] = useState<'sales' | 'denominations' | 'movements'>('sales');

  const isShiftOpen = shift.status === 'Abierta';
  const totalSalesAmount = transactions
    .filter((t) => t.status === 'Completado')
    .reduce((s, t) => s + t.total, 0);
  const completedSalesCount = transactions.filter((t) => t.status === 'Completado').length;
  const cancelledSalesCount = transactions.filter((t) => t.status === 'Cancelada').length;

  return (
    <div className="h-full flex flex-col bg-[#faf7f5] overflow-hidden animate-fade-in">
      {/* Barra superior de la Pantalla Completa */}
      <div className="bg-white border-b border-rose-100 px-6 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-800 transition-colors cursor-pointer"
            title="Volver al control de arqueos"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-800">
                Detalle y Gestión de Turno · {shift.date}
              </h2>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${
                  isShiftOpen
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-slate-100 text-slate-700 border-slate-200'
                }`}
              >
                {isShiftOpen ? 'Turno Abierto / Reabierto' : 'Turno Cerrado (Bloqueado)'}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              {shift.cashRegister} · {shift.branch} · Cajero: <strong className="text-slate-600">{shift.cashier}</strong> · Horario: {shift.openingTime} → {shift.closingTime || 'Actual'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onPrintShift(shift, transactions)}
            className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir Arqueo
          </button>

          {!isShiftOpen && isAdmin && (
            <button
              onClick={() => onReopenClick(shift)}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
            >
              <LockOpen className="w-3.5 h-3.5" />
              Reabrir Caja (Admin)
            </button>
          )}
        </div>
      </div>

      {!isShiftOpen && (
        <div className="mx-6 mt-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Este turno se encuentra cerrado. Las ventas están bloqueadas para cajeros.
              {isAdmin && ' Como Administrador puedes presionar "Reabrir Caja (Admin)" arriba para habilitar la edición o cancelación con registro de auditoría.'}
            </span>
          </div>
        </div>
      )}

      {/* Métricas destacadas del arqueo (CORREGIDO EL BUG DE formatBs) */}
      <div className="p-6 pb-2 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 shrink-0">
        <MetricBox label="Fondo Inicial" value={formatBs(shift.openingAmount)} />
        <MetricBox label="Ventas Totales" value={formatBs(totalSalesAmount)} highlight />
        <MetricBox
          label="Efectivo"
          value={formatBs(shift.countedCash ?? cashExpected(shift))}
          sub={`Esp: ${formatBs(shift.expectedCash ?? cashExpected(shift))}`}
        />
        <MetricBox
          label="QR / Transferencia"
          value={formatBs(shift.countedQr ?? methodExpected(shift, 'QR/Transferencia'))}
          sub={`Esp: ${formatBs(shift.expectedQr ?? methodExpected(shift, 'QR/Transferencia'))}`}
        />
        <MetricBox
          label="Tarjeta"
          value={formatBs(shift.countedCard ?? methodExpected(shift, 'Tarjeta'))}
          sub={`Esp: ${formatBs(shift.expectedCard ?? methodExpected(shift, 'Tarjeta'))}`}
        />
        <MetricBox
          label="Diferencia Total"
          value={`${(shift.difference ?? 0) > 0 ? '+' : ''}${formatBs(shift.difference ?? 0)}`}
          colorClass={
            (shift.difference ?? 0) === 0
              ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
              : (shift.difference ?? 0) > 0
              ? 'text-sky-700 bg-sky-50 border-sky-200'
              : 'text-rose-700 bg-rose-50 border-rose-200'
          }
        />
      </div>

      {/* Sub-pestañas dentro de la pantalla completa */}
      <div className="px-6 flex items-center gap-2 border-b border-rose-100 shrink-0">
        <button
          onClick={() => setSubTab('sales')}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
            subTab === 'sales'
              ? 'border-brand-500 text-brand-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Receipt className="w-4 h-4" />
          Ventas Realizadas en esta Caja ({transactions.length})
        </button>
        <button
          onClick={() => setSubTab('denominations')}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
            subTab === 'denominations'
              ? 'border-brand-500 text-brand-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Coins className="w-4 h-4" />
          Desglose de Billetes y Monedas
        </button>
        <button
          onClick={() => setSubTab('movements')}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition-all flex items-center gap-2 cursor-pointer ${
            subTab === 'movements'
              ? 'border-brand-500 text-brand-600'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <TrendingUp className="w-4 h-4" />
          Movimientos de Turno ({shift.movements.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {subTab === 'sales' && (
          <div className="bg-white rounded-2xl border border-rose-100 p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-800">
                  Control de Ventas de la Caja #{shift.cashRegister}
                </h3>
                <p className="text-xs text-slate-400">
                  Completadas: <strong className="text-emerald-600">{completedSalesCount}</strong> · Canceladas:{' '}
                  <strong className="text-rose-600">{cancelledSalesCount}</strong>
                </p>
              </div>
            </div>

            <ShiftSalesTable
              transactions={transactions}
              isShiftOpen={isShiftOpen}
              onCancelClick={onCancelSaleClick}
              onEditClick={onEditSaleClick}
              onPrintClick={onPrintTicket}
            />
          </div>
        )}

        {subTab === 'denominations' && (
          <div className="bg-white rounded-2xl border border-rose-100 p-6 shadow-sm max-w-2xl mx-auto space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <Coins className="w-5 h-5 text-brand-500" />
              <h3 className="text-base font-bold text-slate-800">Desglose Físico de Billetes y Monedas</h3>
            </div>

            {shift.denominationBreakdown && shift.denominationBreakdown.length > 0 ? (
              <div className="space-y-2">
                {shift.denominationBreakdown.map((d) => (
                  <div key={d.value} className="flex justify-between items-center p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                    <span className="font-semibold text-slate-700">
                      {d.quantity} × {d.label}
                    </span>
                    <span className="font-bold text-slate-800">{formatBs(d.value * d.quantity)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-6">
                Este arqueo se declaró mediante monto directo o no registró desglose por corte.
              </p>
            )}

            {shift.notes && (
              <div className="p-4 rounded-xl bg-rose-50/50 border border-rose-100 text-xs text-slate-700">
                <p className="font-bold mb-1 text-slate-800">Observaciones del Cajero:</p>
                <p className="italic">{shift.notes}</p>
              </div>
            )}
          </div>
        )}

        {subTab === 'movements' && (
          <div className="bg-white rounded-2xl border border-rose-100 p-6 shadow-sm max-w-3xl mx-auto space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
              <TrendingUp className="w-5 h-5 text-brand-500" />
              <h3 className="text-base font-bold text-slate-800">Cronología de Movimientos del Turno</h3>
            </div>

            <div className="space-y-2">
              {shift.movements.map((m) => (
                <div key={m.id} className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <div>
                    <p className="font-semibold text-slate-800">{m.description}</p>
                    <p className="text-[11px] text-slate-400">
                      {m.time} · {m.type}{m.movementKind === 'producto' ? ' (Producto)' : m.paymentMethod ? ` · ${m.paymentMethod}` : ''} · Por {m.user}
                    </p>
                  </div>
                  <span className={`font-bold text-sm ${
                    m.movementKind === 'producto'
                      ? 'text-purple-600'
                      : m.amount >= 0
                      ? 'text-emerald-600'
                      : 'text-rose-600'
                  }`}>
                    {m.movementKind === 'producto' ? 'Inventario' : `${m.amount >= 0 ? '+' : ''}${formatBs(m.amount)}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TABLA INTERACTIVA DE VENTAS CON PAGINACIÓN
// ─────────────────────────────────────────────────────────────────────────────
function ShiftSalesTable({
  transactions,
  isShiftOpen,
  onCancelClick,
  onEditClick,
  onPrintClick,
}: {
  transactions: Transaction[];
  isShiftOpen: boolean;
  onCancelClick: (t: Transaction) => void;
  onEditClick: (t: Transaction) => void;
  onPrintClick: (t: Transaction) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Todos' | 'Completado' | 'Cancelada'>('Todos');
  const [page, setPage] = useState(1);
  const perPage = 10;

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      const matchSearch =
        t.ticketNumber.toLowerCase().includes(search.toLowerCase()) ||
        t.cashier.toLowerCase().includes(search.toLowerCase()) ||
        t.items.some((i) => i.name.toLowerCase().includes(search.toLowerCase()));
      const matchStatus = statusFilter === 'Todos' || t.status === statusFilter;
      return matchSearch && matchStatus;
    });
  }, [transactions, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / perPage));
  const pagedTransactions = useMemo(() => {
    const start = (page - 1) * perPage;
    return filtered.slice(start, start + perPage);
  }, [filtered, page, perPage]);

  // Si cambia el filtro o búsqueda, volver a página 1
  useEffect(() => {
    setPage(1);
  }, [search, statusFilter]);

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por ticket, producto, cajero..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs outline-none focus:ring-1 focus:ring-brand-400"
          />
        </div>

        <div className="flex gap-1.5 shrink-0">
          {(['Todos', 'Completado', 'Cancelada'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                statusFilter === st
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-8 text-slate-400 text-xs">
          No hay ventas que coincidan con la búsqueda.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 uppercase text-[10px] font-bold border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-3">Ticket</th>
                  <th className="py-2.5 px-3">Hora</th>
                  <th className="py-2.5 px-3">Productos Vendidos</th>
                  <th className="py-2.5 px-3">Método de Pago</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-center">Estado</th>
                  <th className="py-2.5 px-3 text-center">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedTransactions.map((t) => {
                  const isCancelled = t.status === 'Cancelada' || t.status === 'Anulado';

                  return (
                    <tr
                      key={t.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        isCancelled ? 'bg-rose-50/30 text-slate-400' : ''
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-800">
                        #{t.ticketNumber}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500">{t.time}</td>
                      <td className="py-2.5 px-3 max-w-xs">
                        <div className="truncate font-medium text-slate-700" title={t.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}>
                          {t.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                          {t.paymentMethod === 'Efectivo' && <Banknote className="w-3.5 h-3.5 text-emerald-600" />}
                          {t.paymentMethod === 'QR/Transferencia' && <QrCode className="w-3.5 h-3.5 text-pink-600" />}
                          {t.paymentMethod === 'Tarjeta' && <CreditCard className="w-3.5 h-3.5 text-sky-600" />}
                          {t.paymentMethod}
                          {t.paymentReference && (
                            <span className="text-[10px] text-slate-400 font-normal">({t.paymentReference})</span>
                          )}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-bold text-slate-800">
                        {formatBs(t.total)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            !isCancelled
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                          title={t.cancelReason ? `Motivo: ${t.cancelReason}` : undefined}
                        >
                          {isCancelled ? 'Cancelada' : 'Completado'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {!isCancelled && isShiftOpen && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditClick(t)}
                                title="Editar Método / Referencia"
                                className="p-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onCancelClick(t)}
                                title="Anular Venta"
                                className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 transition-colors cursor-pointer"
                              >
                                <Ban className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Controles de paginación para Ventas */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-slate-500">
                Mostrando {pagedTransactions.length} de {filtered.length} ventas
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 font-semibold text-slate-700"
                >
                  <ChevronLeft className="w-3 h-3" /> Anterior
                </button>
                <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-brand-600 font-bold border border-rose-100">
                  {page} / {totalPages}
                </span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 font-semibold text-slate-700"
                >
                  Siguiente <ChevronRight className="w-3 h-3" />
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTES AUXILIARES UI
// ─────────────────────────────────────────────────────────────────────────────
function MetricBox({
  label,
  value,
  sub,
  highlight,
  colorClass,
}: {
  label: string;
  value: string;
  sub?: string;
  highlight?: boolean;
  colorClass?: string;
}) {
  return (
    <div
      className={`rounded-2xl border p-3 flex flex-col justify-between ${
        colorClass
          ? colorClass
          : highlight
          ? 'bg-slate-900 border-slate-800 text-white'
          : 'bg-white border-rose-100 text-slate-800'
      }`}
    >
      <span className={`text-[10px] font-semibold uppercase tracking-wider ${highlight ? 'text-slate-400' : 'text-slate-400'}`}>
        {label}
      </span>
      <div className="mt-1">
        <span className={`text-base font-bold ${highlight ? 'text-white' : ''}`}>{value}</span>
        {sub && <p className="text-[10px] text-slate-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  );
}

function MethodDiffRow({ expected, counted, diff }: { expected: number; counted: number; diff: number }) {
  return (
    <div className="rounded-xl bg-slate-50 border border-slate-100 px-3 py-2 space-y-1 text-xs">
      <div className="flex justify-between text-slate-500">
        <span>Esperado</span>
        <span className="font-bold text-slate-700">{formatBs(expected)}</span>
      </div>
      <div className="flex justify-between text-slate-500">
        <span>Declarado</span>
        <span className="font-bold text-slate-700">{formatBs(counted)}</span>
      </div>
      <div className="flex justify-between items-center pt-1 border-t border-dashed border-slate-200">
        <span className="font-semibold text-slate-600">Diferencia</span>
        <span
          className={`font-bold px-2 py-0.5 rounded-md ${
            diff === 0
              ? 'bg-emerald-100 text-emerald-700'
              : diff > 0
              ? 'bg-sky-100 text-sky-700'
              : 'bg-rose-100 text-rose-600'
          }`}
        >
          {diff > 0 ? '+' : ''}{formatBs(diff)}
        </span>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 shadow-sm ${highlight ? 'bg-slate-900 border-slate-800 text-white' : 'bg-white border-rose-100'}`}>
      <p className={`text-xs font-medium ${highlight ? 'text-slate-400' : 'text-slate-400'}`}>{label}</p>
      <p className={`text-xl font-bold ${highlight ? 'text-white' : 'text-slate-800'}`}>{value}</p>
    </div>
  );
}

function OpButton({
  label,
  icon: Icon,
  color,
  onClick,
}: {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  onClick: () => void;
}) {
  const styles: Record<string, string> = {
    emerald: 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100',
    orange: 'bg-orange-50 text-orange-600 hover:bg-orange-100',
    red: 'bg-rose-50 text-rose-600 hover:bg-rose-100',
    purple: 'bg-purple-50 text-purple-600 hover:bg-purple-100',
  };
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${styles[color]}`}
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
    </button>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL DE REGISTRO DE MOVIMIENTOS: DINERO EN EFECTIVO O RETIRO DE PRODUCTOS
// ─────────────────────────────────────────────────────────────────────────────
function MovementModal({
  type,
  products = [],
  onClose,
  onConfirmMoney,
  onConfirmProduct,
}: {
  type: 'Ingreso' | 'Retiro' | 'Gasto' | 'Producto';
  products: Product[];
  onClose: () => void;
  onConfirmMoney: (type: 'Ingreso' | 'Retiro' | 'Gasto', amount: number, description: string) => void;
  onConfirmProduct: (product: Product, quantity: number, reason: string) => void;
}) {
  const [mode, setMode] = useState<'dinero' | 'producto'>(type === 'Producto' ? 'producto' : 'dinero');
  const [subType, setSubType] = useState<'Ingreso' | 'Retiro' | 'Gasto'>(type === 'Producto' ? 'Retiro' : type);

  // Estados dinero
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  // Estados producto
  const [selectedProdId, setSelectedProdId] = useState(products[0]?.id || '');
  const [productSearch, setProductSearch] = useState('');
  const [prodQty, setProdQty] = useState('1');
  const [prodReason, setProdReason] = useState('Degustación a cliente');

  const selectedProduct = products.find((p) => p.id === selectedProdId) || products[0];

  const filteredProds = useMemo(() => {
    return products.filter((p) =>
      p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
      p.category.toLowerCase().includes(productSearch.toLowerCase())
    );
  }, [products, productSearch]);

  const qtyNum = parseFloat(prodQty) || 0;
  const costTotal = (selectedProduct?.cost || 0) * qtyNum;
  const priceTotal = (selectedProduct?.price || 0) * qtyNum;

  const handleSave = () => {
    if (mode === 'dinero') {
      const val = parseFloat(amount) || 0;
      if (val <= 0 || !description.trim()) return;
      onConfirmMoney(subType, val, description.trim());
    } else {
      if (!selectedProduct || qtyNum <= 0 || !prodReason.trim()) return;
      onConfirmProduct(selectedProduct, qtyNum, prodReason.trim());
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm animate-fade-in p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in border border-rose-100">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-800">Registrar Movimiento en Caja</h3>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de modo: Dinero en Efectivo vs Retiro de Mercadería */}
        <div className="p-6 space-y-4">
          <div className="flex bg-slate-100 p-1 rounded-2xl">
            <button
              type="button"
              onClick={() => setMode('dinero')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'dinero'
                  ? 'bg-white text-slate-800 shadow-sm'
                  : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <Banknote className="w-3.5 h-3.5 text-emerald-600" />
              Dinero en Efectivo (Bs)
            </button>
            <button
              type="button"
              onClick={() => setMode('producto')}
              className={`flex-1 py-2 rounded-xl text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                mode === 'producto'
                  ? 'bg-white text-purple-700 shadow-sm'
                  : 'text-slate-500 hover:text-purple-700'
              }`}
            >
              <PackageMinus className="w-3.5 h-3.5 text-purple-600" />
              Retiro de Producto (Inventario)
            </button>
          </div>

          {/* MODO 1: DINERO EN EFECTIVO */}
          {mode === 'dinero' ? (
            <div className="space-y-3.5">
              <div className="grid grid-cols-3 gap-2">
                {(['Ingreso', 'Retiro', 'Gasto'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSubType(t)}
                    className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                      subType === t
                        ? t === 'Ingreso'
                          ? 'bg-emerald-500 text-white border-emerald-500 shadow-sm'
                          : t === 'Retiro'
                          ? 'bg-orange-500 text-white border-orange-500 shadow-sm'
                          : 'bg-rose-500 text-white border-rose-500 shadow-sm'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Monto en Bolivianos (Bs) *</label>
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  autoFocus
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-lg font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Motivo / Descripción obligatoria *</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={
                    subType === 'Gasto'
                      ? 'Ej: Compra de bolsas plásticas'
                      : subType === 'Retiro'
                      ? 'Ej: Retiro parcial a caja fuerte'
                      : 'Ej: Ingreso de cambio'
                  }
                  className="w-full px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 outline-none focus:ring-1 focus:ring-brand-400"
                />
              </div>
            </div>
          ) : (
            /* MODO 2: RETIRO DE PRODUCTOS (MERMA, DEGUSTACIÓN, VENCIMIENTO) */
            <div className="space-y-3.5">
              <div className="bg-purple-50/70 border border-purple-200 p-3 rounded-2xl text-xs text-purple-900 leading-relaxed">
                <p className="font-bold flex items-center gap-1.5 mb-0.5">
                  <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                  Salida de mercadería de inventario
                </p>
                El producto se descontará automáticamente del stock con su debida justificación para el control del administrador.
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Seleccionar Dulce / Producto *</label>
                <select
                  value={selectedProdId}
                  onChange={(e) => setSelectedProdId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400 cursor-pointer"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.emoji} {p.name} · Stock actual: {p.stock} u. (Costo: {formatBs(p.cost)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Cantidad a Retirar *</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    value={prodQty}
                    onChange={(e) => setProdQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400"
                  />
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs flex flex-col justify-center">
                  <span className="text-[10px] text-slate-400">Valor de Costo Total:</span>
                  <span className="font-bold text-slate-700">{formatBs(costTotal)}</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Motivo / Justificación del Retiro *</label>
                <div className="grid grid-cols-2 gap-1.5 mb-2">
                  {['Degustación a cliente', 'Producto dañado/vencido', 'Consumo del personal', 'Muestra comercial'].map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setProdReason(r)}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-all text-left border cursor-pointer ${
                        prodReason === r
                          ? 'bg-purple-100 text-purple-800 border-purple-300'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={prodReason}
                  onChange={(e) => setProdReason(e.target.value)}
                  placeholder="Escribe el motivo detallado..."
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 outline-none focus:ring-1 focus:ring-brand-400"
                />
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-100 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 font-semibold text-xs hover:bg-slate-200 cursor-pointer">
            Cancelar
          </button>
          <button
            onClick={handleSave}
            disabled={
              mode === 'dinero'
                ? !amount || parseFloat(amount) <= 0 || !description.trim()
                : !selectedProduct || qtyNum <= 0 || !prodReason.trim()
            }
            className="flex-1 py-2.5 rounded-xl bg-slate-800 text-white font-bold text-xs hover:bg-slate-900 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            Guardar Movimiento
          </button>
        </div>
      </div>
    </div>
  );
}

function OpenShiftModal({ onClose, onOpen }: { onClose: () => void; onOpen: (amount: number) => void }) {
  const [amount, setAmount] = useState('200');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm animate-fade-in p-4" onClick={onClose}>
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm animate-scale-in border border-rose-100" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-5 border-b border-rose-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-800">Apertura de Turno de Caja</h3>
            <p className="text-xs text-slate-400">Sucursal Cochabamba - Tiquipaya</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-rose-50 flex items-center justify-center text-slate-400 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
              Fondo inicial en efectivo (Bs)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              autoFocus
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full px-4 py-3 rounded-2xl bg-rose-50/30 border border-rose-100 text-xl font-bold text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
              placeholder="0.00"
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[0, 100, 200, 350].map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setAmount(String(v))}
                className={`py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  amount === String(v)
                    ? 'bg-brand-500 text-white shadow-sm'
                    : 'bg-rose-50/50 text-slate-600 hover:bg-rose-100'
                }`}
              >
                Bs {v}
              </button>
            ))}
          </div>
        </div>
        <div className="px-6 py-4 border-t border-rose-100 flex gap-3">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-xs hover:bg-slate-200 cursor-pointer">
            Cancelar
          </button>
          <button
            onClick={() => onOpen(parseFloat(amount) || 0)}
            disabled={amount === '' || parseFloat(amount) < 0}
            className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-500 text-white font-bold text-xs shadow hover:from-brand-500 hover:to-brand-600 disabled:opacity-40 cursor-pointer"
          >
            Abrir turno
          </button>
        </div>
      </div>
    </div>
  );
}
