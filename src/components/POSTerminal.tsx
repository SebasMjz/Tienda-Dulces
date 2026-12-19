import { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Plus,
  Minus,
  Trash2,
  ShoppingCart,
  CreditCard,
  Banknote,
  QrCode,
  X,
  Percent,
  RotateCcw,
  CheckCircle2,
  Receipt,
  AlertTriangle,
  Coins,
  Printer,
  Bell,
  Ban,
  Edit3,
} from 'lucide-react';
import type { Product, CartItem, PaymentMethod, Transaction, EnabledPayments, CashShift, User, PendingPrintJob } from '@/types';
import { CATEGORIES, CATEGORY_COLORS } from '@/constants';
import { formatBs } from '@/utils/currency';
import { getLocalDateString } from '@/utils/date';
import { playSuccessSound } from '@/utils/sound';
import { printInterceptorService } from '@/services/printInterceptorService';

interface POSTerminalProps {
  products: Product[];
  onCheckout: (transaction: Transaction, cart: CartItem[]) => void;
  cashierName: string;
  currentUser?: User | null;
  storeQrImage: string | null;
  enabledPayments: EnabledPayments;
  shift?: CashShift | null;
  onNavigateToCash?: () => void;
  categories?: string[];
}

const ALL_METHODS: { id: PaymentMethod; label: string; icon: typeof Banknote }[] = [
  { id: 'Efectivo', label: 'Efectivo', icon: Banknote },
  { id: 'Tarjeta', label: 'Tarjeta', icon: CreditCard },
  { id: 'QR/Transferencia', label: 'QR / Transferencia', icon: QrCode },
];

function isMethodEnabled(m: PaymentMethod, enabled: EnabledPayments): boolean {
  if (m === 'Efectivo') return enabled.cash;
  if (m === 'Tarjeta') return enabled.card;
  return enabled.qr;
}

export function POSTerminal({
  products,
  onCheckout,
  cashierName,
  currentUser,
  storeQrImage,
  enabledPayments,
  shift,
  onNavigateToCash,
  categories,
}: POSTerminalProps) {
  const isShiftOpen = shift?.status === 'Abierta';
  const baseCategories = categories && categories.length > 0 ? categories : CATEGORIES;
  const categoryList = baseCategories.includes('Servicios') ? baseCategories : [...baseCategories, 'Servicios'];
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<string>('Todas');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discount, setDiscount] = useState(0);
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Efectivo');
  const [cashReceived, setCashReceived] = useState('');
  const [paymentReference, setPaymentReference] = useState('');
  const [saleSuccessNotification, setSaleSuccessNotification] = useState<{
    ticketNumber: string;
    total: number;
    paymentMethod: string;
  } | null>(null);

  // Estados para cola de cobro de impresiones en espera en el POS
  const [pendingPrintJobs, setPendingPrintJobs] = useState<PendingPrintJob[]>([]);
  const [currentPendingIndex, setCurrentPendingIndex] = useState(0);
  const [selectedJobPayment, setSelectedJobPayment] = useState<PaymentMethod>('Efectivo');
  const [customJobPrice, setCustomJobPrice] = useState<Record<string, number>>({});
  const [customJobNote, setCustomJobNote] = useState<Record<string, string>>({});

  const refreshPendingPrints = async () => {
    try {
      const jobs = await printInterceptorService.getPendingJobs();
      setPendingPrintJobs(jobs);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshPendingPrints();
    const unsubscribe = printInterceptorService.subscribe((res) => {
      if (res.mode === 'pending') {
        refreshPendingPrints();
        playSuccessSound();
      }
    });
    const interval = setInterval(refreshPendingPrints, 3000);
    return () => {
      unsubscribe();
      clearInterval(interval);
    };
  }, []);

  const handleQuickBillJob = async (job: PendingPrintJob, method: PaymentMethod) => {
    if (!isShiftOpen) {
      alert('La caja está cerrada. Debes abrir un turno para declarar y cobrar impresiones.');
      return;
    }

    const finalPrice =
      customJobPrice[job.id] !== undefined ? customJobPrice[job.id] : job.totalPrice;
    const finalNote = customJobNote[job.id]?.trim() || '';

    const productInfo = printInterceptorService.resolveProductForJob(job.isColor, job.paperSize);
    const unitPrice =
      job.pages > 0 ? Math.round((finalPrice / job.pages) * 100) / 100 : finalPrice;

    const existingProduct = products.find((p) => p.id === productInfo.id) || {
      id: productInfo.id,
      name: productInfo.name,
      sku: productInfo.id,
      barcode: productInfo.id,
      category: 'Servicios',
      cost: 0.1,
      price: unitPrice,
      stock: 999999,
      minStock: 0,
      emoji: job.isColor ? '🎨' : '📄',
      color: '#64748b',
      isService: true,
    };

    const now = new Date();
    const ticketNumber = `IMP-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    const txId = `tx_${Date.now()}`;
    const cartItem: CartItem = {
      product: existingProduct,
      quantity: job.pages,
    };

    const docDescription = finalNote
      ? `${productInfo.name} (${job.pages} pág${job.pages > 1 ? 's' : ''}) - ${job.documentName.slice(0, 25)} [${finalNote}]`
      : `${productInfo.name} (${job.pages} pág${job.pages > 1 ? 's' : ''}) - ${job.documentName.slice(0, 30)}`;

    const transaction: Transaction = {
      id: txId,
      ticketNumber,
      date: getLocalDateString(now),
      time: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      cashier: cashierName,
      items: [
        {
          name: docDescription,
          quantity: job.pages,
          price: unitPrice,
        },
      ],
      subtotal: finalPrice,
      discount: 0,
      total: finalPrice,
      paymentMethod: method,
      cashReceived: finalPrice,
      change: 0,
      paymentReference: finalNote
        ? `Job #${job.jobId} · ${job.printerName} · ${finalNote}`
        : `Job #${job.jobId} · ${job.printerName}`,
      status: 'Completado',
      shiftId: shift?.id,
      saleType: 'print_auto',
      externalJobRef: `Job #${job.jobId} · ${job.documentName}`,
    };

    onCheckout(transaction, [cartItem]);
    await printInterceptorService.markJobBilled(job.id, txId);
    playSuccessSound();
    setSaleSuccessNotification({
      ticketNumber: transaction.ticketNumber,
      total: transaction.total,
      paymentMethod: transaction.paymentMethod,
    });
    setPendingPrintJobs((prev) => prev.filter((j) => j.id !== job.id));
    setCurrentPendingIndex(0);
  };

  const handleVoidJob = async (jobId: string) => {
    const confirmVoid = window.confirm(
      '¿Estás seguro de anular esta impresión? Quedará registrada como ANULADA en el sistema.'
    );
    if (!confirmVoid) return;
    await printInterceptorService.voidJob(jobId, 'Anulada manualmente en Terminal POS', cashierName);
    setPendingPrintJobs((prev) => prev.filter((j) => j.id !== jobId));
    setCurrentPendingIndex(0);
  };

  // Auto-cierre de la animación de confirmación sin bloquear la pantalla
  useEffect(() => {
    if (!saleSuccessNotification) return;
    const timer = setTimeout(() => {
      setSaleSuccessNotification(null);
    }, 2400);
    return () => clearTimeout(timer);
  }, [saleSuccessNotification]);

  const availableMethods = ALL_METHODS.filter((m) => isMethodEnabled(m.id, enabledPayments));

  // Si desde Configuración se desactiva el método elegido, volver al primero habilitado
  useEffect(() => {
    if (!isMethodEnabled(paymentMethod, enabledPayments) && availableMethods.length > 0) {
      setPaymentMethod(availableMethods[0].id);
    }
  }, [enabledPayments, paymentMethod, availableMethods]);

  // Sincronizar método de cobro de impresiones con los métodos habilitados
  useEffect(() => {
    if (availableMethods.length > 0 && !availableMethods.some((m) => m.id === selectedJobPayment)) {
      setSelectedJobPayment(availableMethods[0].id);
    }
  }, [availableMethods, selectedJobPayment]);

  // Atajos de teclado nativos para POS: F2 para cobrar, Escape para cerrar
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        if (cart.length > 0 && !paymentModalOpen) {
          if (!isShiftOpen) {
            alert('La caja se encuentra cerrada. Por favor abre tu turno en el módulo de Arqueo de Caja.');
            return;
          }
          openPayment();
        }
      } else if (e.key === 'Escape') {
        if (paymentModalOpen) {
          setPaymentModalOpen(false);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cart.length, paymentModalOpen, isShiftOpen]);

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const isServ = p.isService || p.id.startsWith('SERV-IMP-') || p.category === 'Servicios';

      // En "Todas": no mostrar servicios
      if (activeCategory === 'Todas' && isServ) {
        return false;
      }

      // En "Servicios": mostrar exclusivamente servicios
      if (activeCategory === 'Servicios' && !isServ) {
        return false;
      }

      // En otras categorías específicas: filtrar por la categoría exacta
      if (activeCategory !== 'Todas' && activeCategory !== 'Servicios' && p.category !== activeCategory) {
        return false;
      }

      const matchesSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.sku.toLowerCase().includes(search.toLowerCase());

      return matchesSearch;
    });
  }, [products, search, activeCategory]);

  const subtotal = cart.reduce((s, i) => s + i.product.price * i.quantity, 0);
  const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
  const totalItems = cart.reduce((s, i) => s + i.quantity, 0);

  const change = cashReceived ? Math.max(0, parseFloat(cashReceived) - total) : 0;

  const isUnlimitedProduct = (p: Product) =>
    Boolean(p.isService || p.category === 'Servicios' || p.id.startsWith('SERV-IMP-'));

  const addToCart = (product: Product) => {
    const unlimited = isUnlimitedProduct(product);
    if (!unlimited && product.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (!unlimited && existing.quantity >= product.stock) return prev;
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const updateQty = (id: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== id) return i;
          const newQty = i.quantity + delta;
          if (!isUnlimitedProduct(i.product) && newQty > i.product.stock) return i;
          return { ...i, quantity: newQty };
        })
        .filter((i) => i.quantity > 0)
    );
  };

  const removeFromCart = (id: string) => {
    setCart((prev) => prev.filter((i) => i.product.id !== id));
  };

  const clearCart = () => {
    setCart([]);
    setDiscount(0);
  };

  const handleCheckout = () => {
    if (!isShiftOpen) {
      alert('No se puede completar la venta porque la caja está cerrada.');
      return;
    }
    const transaction: Transaction = {
      id: `t${Date.now()}`,
      ticketNumber: `A-${String(Math.floor(Math.random() * 900) + 200)}`,
      date: getLocalDateString(),
      time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      cashier: cashierName,
      items: cart.map((i) => ({ name: i.product.name, quantity: i.quantity, price: i.product.price })),
      subtotal,
      discount,
      total,
      paymentMethod,
      cashReceived: paymentMethod === 'Efectivo' ? parseFloat(cashReceived) || total : undefined,
      change: paymentMethod === 'Efectivo' ? change : undefined,
      paymentReference: paymentMethod === 'QR/Transferencia' ? paymentReference.trim() || undefined : undefined,
      status: 'Completado',
    };

    onCheckout(transaction, cart);
    setPaymentModalOpen(false);
    clearCart();
    setCashReceived('');
    setPaymentReference('');
    playSuccessSound();
    setSaleSuccessNotification({
      ticketNumber: transaction.ticketNumber,
      total: transaction.total,
      paymentMethod: transaction.paymentMethod,
    });
  };

  const openPayment = () => {
    if (!isShiftOpen) {
      alert('La caja está cerrada. Debes abrir un turno en el módulo de Arqueo de Caja para poder registrar ventas.');
      return;
    }
    if (availableMethods.length === 0) return;
    if (!isMethodEnabled(paymentMethod, enabledPayments)) {
      setPaymentMethod(availableMethods[0].id);
    }
    setPaymentReference('');
    setPaymentModalOpen(true);
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Product browser */}
      <div className="flex-1 flex flex-col overflow-hidden p-5 gap-4">
        {/* Search bar */}
        <div className="flex gap-3">
          <div className="flex-1 flex items-center gap-3 px-4 py-3 rounded-xl bg-white border border-slate-200 focus-within:ring-2 focus-within:ring-brand-200 transition-all">
            <Search className="w-5 h-5 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por nombre o SKU..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 outline-none"
            />
          </div>
        </div>

        {/* Banner de alerta si la caja está cerrada */}
        {!isShiftOpen && (
          <div className="bg-amber-50 border border-amber-200 text-amber-900 px-4 py-3 rounded-2xl flex items-center justify-between gap-3 animate-fade-in shadow-sm">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <p className="text-xs font-bold">Caja cerrada · Ventas bloqueadas</p>
                <p className="text-[11px] text-amber-700">Debes realizar la apertura de turno con el fondo inicial antes de poder cobrar.</p>
              </div>
            </div>
            {onNavigateToCash && (
              <button
                type="button"
                onClick={onNavigateToCash}
                className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md shadow-amber-600/20 transition-all shrink-0 cursor-pointer"
              >
                Abrir caja ahora
              </button>
            )}
          </div>
        )}

        {/* Notificación en espera de cobro de impresiones */}
        {pendingPrintJobs.length > 0 && (() => {
          const safeIndex = Math.min(currentPendingIndex, pendingPrintJobs.length - 1);
          const activeJob = pendingPrintJobs[safeIndex];
          if (!activeJob) return null;

          const currentPrice =
            customJobPrice[activeJob.id] !== undefined
              ? customJobPrice[activeJob.id]
              : activeJob.totalPrice;
          const currentNote = customJobNote[activeJob.id] ?? '';

          return (
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-4 shadow-xl border border-indigo-500/40 animate-scale-in space-y-3">
              {/* Fila superior: Documento e Importe Editable */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/30 border border-indigo-400/40 flex items-center justify-center text-indigo-300 shrink-0">
                    <Printer className="w-5 h-5 animate-pulse" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-300 flex items-center gap-1">
                        <Bell className="w-3.5 h-3.5 text-amber-400" />
                        Impresión en espera de cobro
                      </span>
                      {pendingPrintJobs.length > 1 && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          {safeIndex + 1} de {pendingPrintJobs.length} en cola
                        </span>
                      )}
                    </div>
                    <h4 className="font-bold text-sm text-white mt-0.5 truncate max-w-md">
                      {activeJob.documentName}
                    </h4>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <label className="text-[10px] text-slate-300 uppercase tracking-wider block font-bold">
                      Precio a cobrar (Bs)
                    </label>
                    <div className="flex items-center gap-1 justify-end mt-0.5">
                      <span className="text-xs font-bold text-slate-400">Bs</span>
                      <input
                        type="number"
                        step="0.10"
                        min="0"
                        value={currentPrice === 0 ? '' : currentPrice}
                        placeholder="0.00"
                        onChange={(e) => {
                          const val = parseFloat(e.target.value);
                          setCustomJobPrice((prev) => ({
                            ...prev,
                            [activeJob.id]: isNaN(val) ? 0 : Math.max(0, val),
                          }));
                        }}
                        className="w-24 px-2 py-1 text-right text-base font-black text-emerald-300 bg-white/10 border border-white/20 rounded-xl focus:bg-white/20 focus:ring-2 focus:ring-emerald-400 outline-none transition-all"
                      />
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-300 bg-white/10 px-2.5 py-1.5 rounded-lg border border-white/10 shrink-0">
                    {activeJob.pages} pág(s) · {activeJob.isColor ? '🎨 Color' : '📄 B/N'} · {activeJob.paperSize}
                  </div>
                </div>
              </div>

              {/* Fila intermedia: Comentario / Glosa opcional */}
              <div className="flex items-center gap-2">
                <Edit3 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <input
                  type="text"
                  placeholder="Comentario / Glosa opcional (ej: Papel fotográfico, descuento acordado)..."
                  value={currentNote}
                  onChange={(e) => {
                    const text = e.target.value;
                    setCustomJobNote((prev) => ({
                      ...prev,
                      [activeJob.id]: text,
                    }));
                  }}
                  className="w-full px-3 py-1.5 text-xs text-white placeholder-slate-400 bg-white/5 border border-white/10 rounded-xl focus:bg-white/10 focus:ring-1 focus:ring-indigo-400 outline-none transition-all"
                />
              </div>

              {/* Declaración de método de pago y acciones */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-300">Declarar método de pago:</span>
                  <div className="flex items-center gap-1.5 p-1 bg-white/10 rounded-xl border border-white/10">
                    {availableMethods.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedJobPayment(m.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer ${
                          selectedJobPayment === m.id
                            ? m.id === 'Efectivo'
                              ? 'bg-emerald-500 text-white shadow-sm'
                              : m.id === 'Tarjeta'
                              ? 'bg-blue-500 text-white shadow-sm'
                              : 'bg-purple-500 text-white shadow-sm'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        <m.icon className="w-3.5 h-3.5" />
                        {m.id === 'QR/Transferencia' ? 'QR' : m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {pendingPrintJobs.length > 1 && (
                    <div className="flex items-center gap-1 mr-2">
                      <button
                        type="button"
                        onClick={() => setCurrentPendingIndex((prev) => (prev > 0 ? prev - 1 : pendingPrintJobs.length - 1))}
                        className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                        title="Anterior trabajo"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentPendingIndex((prev) => (prev < pendingPrintJobs.length - 1 ? prev + 1 : 0))}
                        className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs text-slate-300 hover:text-white transition-colors cursor-pointer"
                        title="Siguiente trabajo"
                      >
                        →
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => handleQuickBillJob(activeJob, selectedJobPayment)}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-600 hover:to-emerald-700 text-white font-bold text-xs shadow-md shadow-emerald-600/30 transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Declarar y Cobrar (Bs {currentPrice.toFixed(2)})
                  </button>

                  <button
                    type="button"
                    onClick={() => handleVoidJob(activeJob.id)}
                    className="px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-300 hover:text-white text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5"
                    title="Anular impresión (Quedará registrada como ANULADA)"
                  >
                    <Ban className="w-3.5 h-3.5 text-rose-400" />
                    Anular
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Category filter */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          <CategoryChip
            label="Todas"
            active={activeCategory === 'Todas'}
            onClick={() => setActiveCategory('Todas')}
          />
          {categoryList.map((cat) => (
            <CategoryChip
              key={cat}
              label={cat}
              active={activeCategory === cat}
              onClick={() => setActiveCategory(cat)}
            />
          ))}
        </div>

        {/* Product grid */}
        <div className="flex-1 overflow-y-auto -mx-1 px-1">
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3 pb-2">
            {filtered.map((product) => {
              const unlimited = isUnlimitedProduct(product);
              const outOfStock = !unlimited && product.stock <= 0;
              const lowStock = !unlimited && product.stock > 0 && product.stock < product.minStock;
              return (
                <button
                  key={product.id}
                  onClick={() => addToCart(product)}
                  disabled={outOfStock}
                  className={`group relative bg-white rounded-2xl border border-slate-200 p-3 text-left transition-all duration-200 ${outOfStock
                      ? 'opacity-50 cursor-not-allowed'
                      : 'hover:border-brand-300 hover:shadow-lg hover:shadow-brand-100/50 hover:-translate-y-0.5 active:scale-95'
                    }`}
                >
                  {/* Category badge */}
                  <span
                    className={`absolute top-3 right-3 text-[10px] font-semibold px-2 py-0.5 rounded-full border ${CATEGORY_COLORS[product.category]}`}
                  >
                    {product.category}
                  </span>

                  {/* Product visual */}
                  <div className={`w-full aspect-square rounded-xl ${product.color} flex items-center justify-center mb-3 relative overflow-hidden`}>
                    <span className="text-4xl group-hover:scale-110 transition-transform duration-200">{product.emoji}</span>
                    {outOfStock && (
                      <div className="absolute inset-0 bg-slate-900/10 flex items-center justify-center">
                        <span className="text-xs font-bold text-slate-600 bg-white/80 px-2 py-1 rounded-md">AGOTADO</span>
                      </div>
                    )}
                    {lowStock && (
                      <span className="absolute bottom-1.5 left-1.5 text-[10px] font-semibold text-orange-700 bg-orange-100 px-1.5 py-0.5 rounded-md">
                        Bajo stock
                      </span>
                    )}
                  </div>

                  {/* Info */}
                  <p className="text-sm font-semibold text-slate-800 leading-tight line-clamp-2 mb-1">{product.name}</p>
                  <p className="text-xs text-slate-400 mb-2">SKU: {product.sku}</p>

                  <div className="flex items-center justify-between">
                    <span className="text-lg font-bold text-brand-600">Bs {product.price}</span>
                    <span className={`text-xs font-medium ${unlimited ? 'text-indigo-600 font-semibold' : outOfStock ? 'text-slate-400' : lowStock ? 'text-orange-500' : 'text-slate-500'}`}>
                      {unlimited ? 'Sin límite' : `${product.stock} pzs`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
          {filtered.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-slate-400 gap-2">
              <Search className="w-10 h-10 opacity-40" />
              <p className="text-sm">No se encontraron productos</p>
            </div>
          )}
        </div>
      </div>

      {/* Cart panel */}
      <div className="w-96 shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden">
        {/* Cart header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-lg bg-brand-50 flex items-center justify-center">
              <ShoppingCart className="w-5 h-5 text-brand-600" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-800">Ticket actual</h3>
              <p className="text-xs text-slate-400">{totalItems} artículo{totalItems !== 1 ? 's' : ''}</p>
            </div>
          </div>
          {cart.length > 0 && (
            <button
              onClick={clearCart}
              className="text-xs font-medium text-slate-400 hover:text-red-500 transition-colors flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Limpiar
            </button>
          )}
        </div>

        {/* Cart items */}
        <div className="flex-1 overflow-y-auto px-4 py-3">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-slate-300 gap-3">
              <div className="w-20 h-20 rounded-full bg-slate-50 flex items-center justify-center">
                <ShoppingCart className="w-10 h-10" />
              </div>
              <p className="text-sm font-medium text-slate-400">Ticket vacío</p>
              <p className="text-xs text-slate-400 text-center max-w-[200px]">Toca un producto para añadirlo al ticket de venta</p>
            </div>
          ) : (
            <div className="space-y-2">
              {cart.map((item) => (
                <div
                  key={item.product.id}
                  className="flex items-center gap-3 p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 transition-colors group"
                >
                  <div className={`w-11 h-11 rounded-lg ${item.product.color} flex items-center justify-center shrink-0 text-xl`}>
                    {item.product.emoji}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 truncate">{item.product.name}</p>
                    <p className="text-xs text-slate-400">Bs {item.product.price} c/u</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => updateQty(item.product.id, -1)}
                      className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:border-brand-300 hover:text-brand-600 transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-bold text-slate-700">{item.quantity}</span>
                    <button
                      onClick={() => updateQty(item.product.id, 1)}
                      disabled={item.quantity >= item.product.stock}
                      className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-600 hover:border-brand-300 hover:text-brand-600 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-right shrink-0 w-16">
                    <p className="text-sm font-bold text-slate-800">Bs {item.product.price * item.quantity}</p>
                    <button
                      onClick={() => removeFromCart(item.product.id)}
                      className="text-xs text-slate-300 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5 inline" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Summary & actions */}
        {cart.length > 0 && (
          <div className="border-t border-slate-200 p-4 space-y-3 shrink-0">
            {/* Discount */}
            <div className="flex items-center gap-2">
              <div className="flex-1 flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <Percent className="w-4 h-4 text-slate-400" />
                <input
                  type="number"
                  placeholder="Descuento (Bs)"
                  value={discount || ''}
                  onChange={(e) => setDiscount(Math.max(0, parseFloat(e.target.value) || 0))}
                  className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 outline-none w-full"
                />
              </div>
              {[0, 10, 20].map((d) => (
                <button
                  key={d}
                  onClick={() => setDiscount(d)}
                  className={`px-2.5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${discount === d
                      ? 'bg-brand-500 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                >
                  Bs {d}
                </button>
              ))}
            </div>

            {/* Totals */}
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-500">
                <span>Subtotal</span>
                <span className="font-medium">{formatBs(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-emerald-600">
                  <span>Descuento</span>
                  <span className="font-medium">-{formatBs(discount)}</span>
                </div>
              )}
              <div className="flex justify-between items-center pt-2 border-t border-slate-200">
                <span className="text-base font-bold text-slate-800">Total</span>
                <span className="text-2xl font-bold text-brand-600">{formatBs(total)}</span>
              </div>
            </div>

            {/* Action buttons */}
            {isShiftOpen ? (
              <button
                onClick={openPayment}
                disabled={availableMethods.length === 0}
                className="w-full py-4 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 text-white font-bold text-base shadow-lg shadow-brand-200 hover:shadow-xl hover:shadow-brand-300 hover:from-brand-600 hover:to-brand-700 transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                <CreditCard className="w-5 h-5" />
                {availableMethods.length === 0 ? 'Sin métodos de pago habilitados' : `Cobrar ${formatBs(total)} (F2)`}
              </button>
            ) : (
              <button
                type="button"
                onClick={onNavigateToCash}
                className="w-full py-4 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-sm shadow-lg shadow-amber-200 transition-all flex items-center justify-center gap-2 cursor-pointer animate-pulse"
              >
                <AlertTriangle className="w-5 h-5" />
                Caja cerrada · Abrir turno para cobrar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Payment Modal */}
      {paymentModalOpen && availableMethods.length > 0 && (
        <PaymentModal
          total={total}
          methods={availableMethods}
          paymentMethod={paymentMethod}
          setPaymentMethod={setPaymentMethod}
          cashReceived={cashReceived}
          setCashReceived={setCashReceived}
          change={change}
          onConfirm={handleCheckout}
          onClose={() => setPaymentModalOpen(false)}
          storeQrImage={storeQrImage}
          paymentReference={paymentReference}
          setPaymentReference={setPaymentReference}
        />
      )}

      {/* Notificación flotante de confirmación automática (no bloqueante + sonido check) */}
      {saleSuccessNotification && (
        <div
          onClick={() => setSaleSuccessNotification(null)}
          className="fixed top-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-3.5 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 text-white shadow-2xl shadow-emerald-950/40 border border-emerald-400/40 animate-fade-in cursor-pointer backdrop-blur-md transition-all hover:scale-[1.02]"
        >
          <div className="w-10 h-10 rounded-2xl bg-white/20 flex items-center justify-center shrink-0 border border-white/30 shadow-inner">
            <CheckCircle2 className="w-6 h-6 text-white animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-sm tracking-wide">¡Venta completada con éxito!</span>
              <span className="text-[11px] bg-white/25 px-2.5 py-0.5 rounded-full font-mono font-bold border border-white/20">
                #{saleSuccessNotification.ticketNumber}
              </span>
            </div>
            <p className="text-xs text-emerald-100 mt-0.5">
              Cobrado: <strong className="text-white font-mono text-sm">{formatBs(saleSuccessNotification.total)}</strong> ({saleSuccessNotification.paymentMethod}) · Listo para nueva venta
            </p>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setSaleSuccessNotification(null);
            }}
            className="w-7 h-7 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 transition-colors ml-3 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}

function CategoryChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-xl text-sm font-semibold whitespace-nowrap transition-all ${active
          ? 'bg-slate-800 text-white shadow-md'
          : 'bg-white text-slate-600 border border-slate-200 hover:border-slate-300 hover:bg-slate-50'
        }`}
    >
      {label}
    </button>
  );
}

interface PaymentModalProps {
  total: number;
  methods: { id: PaymentMethod; label: string; icon: typeof Banknote }[];
  paymentMethod: PaymentMethod;
  setPaymentMethod: (m: PaymentMethod) => void;
  cashReceived: string;
  setCashReceived: (s: string) => void;
  change: number;
  onConfirm: () => void;
  onClose: () => void;
  storeQrImage: string | null;
  paymentReference: string;
  setPaymentReference: (s: string) => void;
}

function PaymentModal({
  total, methods, paymentMethod, setPaymentMethod, cashReceived, setCashReceived, change, onConfirm, onClose,
  storeQrImage, paymentReference, setPaymentReference,
}: PaymentModalProps) {
  const gridCols = methods.length === 1 ? 'grid-cols-1' : methods.length === 2 ? 'grid-cols-2' : 'grid-cols-3';

  // Denominaciones bolivianas oficiales: monedas de 2 y 5; billetes de 10, 20, 50, 100, 200
  const bolivianDenominations = [2, 5, 10, 20, 50, 100, 200];
  const eligibleDenoms = bolivianDenominations.filter((d) => d >= total);
  if (eligibleDenoms.length === 0) {
    eligibleDenoms.push(Math.ceil(total / 50) * 50);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 animate-fade-in p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 flex items-center justify-center">
              <Receipt className="w-5 h-5 text-brand-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-800">Cobrar venta</h3>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          {/* Total */}
          <div className="text-center py-4 bg-gradient-to-br from-brand-50 to-accent-50 rounded-2xl">
            <p className="text-sm text-slate-500 mb-1">Total a cobrar (Bs)</p>
            <p className="text-4xl font-bold text-brand-600">{formatBs(total)}</p>
          </div>

          {/* Payment methods (según Configuración) */}
          <div>
            <p className="text-sm font-semibold text-slate-700 mb-2">Método de pago</p>
            <div className={`grid ${gridCols} gap-2`}>
              {methods.map((m) => {
                const Icon = m.icon;
                const active = paymentMethod === m.id;
                return (
                  <button
                    key={m.id}
                    onClick={() => setPaymentMethod(m.id)}
                    className={`flex flex-col items-center gap-1.5 py-4 rounded-xl border-2 transition-all ${active
                        ? 'border-brand-500 bg-brand-50 text-brand-600'
                        : 'border-slate-200 text-slate-500 hover:border-slate-300'
                      }`}
                  >
                    <Icon className="w-6 h-6" />
                    <span className="text-xs font-semibold">{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Cash input */}
          {paymentMethod === 'Efectivo' && (
            <div className="space-y-3 animate-fade-in">
              <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-slate-50 border border-slate-200 focus-within:ring-2 focus-within:ring-brand-200">
                <span className="text-slate-400 font-medium text-sm font-bold">Bs</span>
                <input
                  type="number"
                  placeholder="Efectivo recibido (Bs)"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  className="flex-1 bg-transparent text-lg font-bold text-slate-700 placeholder:text-slate-400 outline-none"
                  autoFocus
                />
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                <button
                  type="button"
                  onClick={() => setCashReceived(total.toFixed(2))}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${parseFloat(cashReceived) === total
                      ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                      : 'bg-brand-50 text-brand-700 border-brand-200 hover:bg-brand-100'
                    }`}
                >
                  Exacto ({formatBs(total)})
                </button>
                {eligibleDenoms.slice(0, 5).map((amt) => {
                  const isSelected = parseFloat(cashReceived) === amt;
                  return (
                    <button
                      type="button"
                      key={amt}
                      onClick={() => setCashReceived(amt.toFixed(2))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${isSelected
                          ? 'bg-slate-800 text-white border-slate-800 shadow-sm'
                          : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                        }`}
                    >
                      Bs {amt}
                    </button>
                  );
                })}
              </div>
              {cashReceived && parseFloat(cashReceived) >= total && (
                <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-emerald-50 border border-emerald-200 animate-fade-in">
                  <span className="text-sm font-semibold text-emerald-700">Cambio a devolver</span>
                  <span className="text-2xl font-bold text-emerald-600">{formatBs(change)}</span>
                </div>
              )}
              {cashReceived && parseFloat(cashReceived) < total && (
                <div className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 animate-fade-in">
                  <span className="text-sm font-semibold text-red-600">El efectivo recibido es insuficiente</span>
                </div>
              )}
            </div>
          )}

          {paymentMethod === 'Tarjeta' && (
            <div className="text-center py-6 bg-slate-50 rounded-xl animate-fade-in">
              <CreditCard className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm text-slate-500">Inserte o aproxime la tarjeta en el terminal</p>
            </div>
          )}

          {paymentMethod === 'QR/Transferencia' && (
            <div className="space-y-3 animate-fade-in">
              <div className="text-center py-4 bg-slate-50 rounded-xl">
                {storeQrImage ? (
                  <>
                    <img
                      src={storeQrImage}
                      alt="QR de cobro de la tienda"
                      className="w-44 h-44 object-contain mx-auto rounded-xl bg-white border border-slate-200 p-2"
                    />
                    <p className="text-sm text-slate-500 mt-2">Escanea este QR para pagar {formatBs(total)}</p>
                  </>
                ) : (
                  <>
                    <QrCode className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                    <p className="text-sm text-slate-500">La tienda aún no cargó su QR.</p>
                    <p className="text-xs text-slate-400">Súbelo en Configuración → QR de cobro.</p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200 transition-colors"
          >
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            disabled={paymentMethod === 'Efectivo' && (!cashReceived || parseFloat(cashReceived) < total)}
            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 text-white font-bold shadow-lg shadow-brand-200 hover:from-brand-600 hover:to-brand-700 transition-all active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Confirmar pago
          </button>
        </div>
      </div>
    </div>
  );
}
