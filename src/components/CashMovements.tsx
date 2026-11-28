import { useState, useMemo } from 'react';
import {
  ArrowLeftRight,
  Plus,
  Minus,
  Receipt,
  PackageMinus,
  TrendingUp,
  TrendingDown,
  Search,
  Filter,
  Vault,
  Calendar,
  Clock,
  UserCheck,
  AlertCircle,
  X,
  CheckCircle2,
} from 'lucide-react';
import type { CashShift, CashMovement, User, Product } from '@/types';
import { formatBs } from '@/utils/currency';
import { auditService } from '@/services/auditService';
import { shiftService } from '@/services/shiftService';

interface CashMovementsProps {
  shift: CashShift | null;
  setShift: React.Dispatch<React.SetStateAction<CashShift | null>>;
  currentUser: User;
  products: Product[];
  history?: CashShift[];
  onProductWithdrawal?: (productId: string, quantity: number, reason: string) => Promise<void>;
  onNavigateToCash?: () => void;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function CashMovements({
  shift,
  setShift,
  currentUser,
  products,
  history = [],
  onProductWithdrawal,
  onNavigateToCash,
}: CashMovementsProps) {
  const isShiftOpen = shift?.status === 'Abierta';
  const canOperate = currentUser.role !== 'Cajero' || isShiftOpen;

  const [activeTab, setActiveTab] = useState<'current' | 'history'>('current');
  const [filterType, setFilterType] = useState<string>('Todos');
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState<null | 'Ingreso' | 'Retiro' | 'Gasto' | 'Producto'>(null);

  // Lista de movimientos según la pestaña seleccionada
  const activeMovements: (CashMovement & { shiftDate?: string; shiftRegister?: string })[] = useMemo(() => {
    if (activeTab === 'current') {
      if (!shift) return [];
      return shift.movements.map((m) => ({
        ...m,
        shiftDate: shift.date,
        shiftRegister: shift.cashRegister,
      }));
    } else {
      // De los turnos cerrados
      const list: (CashMovement & { shiftDate?: string; shiftRegister?: string })[] = [];
      for (const s of history) {
        for (const m of s.movements) {
          list.push({
            ...m,
            shiftDate: s.date,
            shiftRegister: s.cashRegister,
          });
        }
      }
      return list;
    }
  }, [activeTab, shift, history]);

  // Filtrado por tipo y búsqueda
  const filteredMovements = useMemo(() => {
    return activeMovements
      .filter((m) => {
        if (filterType === 'Ingreso') return m.type === 'Ingreso' && m.movementKind !== 'producto';
        if (filterType === 'Retiro') return m.type === 'Retiro' && m.movementKind !== 'producto';
        if (filterType === 'Gasto') return m.type === 'Gasto' && m.movementKind !== 'producto';
        if (filterType === 'Producto') return m.movementKind === 'producto';
        return true;
      })
      .filter((m) => {
        if (!search.trim()) return true;
        const q = search.toLowerCase();
        return (
          m.description.toLowerCase().includes(q) ||
          m.user.toLowerCase().includes(q) ||
          (m.productName && m.productName.toLowerCase().includes(q))
        );
      })
      .reverse(); // Mostrar más recientes primero
  }, [activeMovements, filterType, search]);

  // Métricas del turno activo
  const metrics = useMemo(() => {
    const movements = shift?.movements || [];
    let ingresos = 0;
    let retiros = 0;
    let gastos = 0;
    let productosCount = 0;
    let productosCosto = 0;

    for (const m of movements) {
      if (m.type === 'Venta') continue; // Las ventas tienen su propio apartado
      if (m.movementKind === 'producto') {
        productosCount += m.quantity || 1;
        productosCosto += (m.productCost || 0) * (m.quantity || 1);
      } else if (m.type === 'Ingreso') {
        ingresos += Math.abs(m.amount);
      } else if (m.type === 'Retiro') {
        retiros += Math.abs(m.amount);
      } else if (m.type === 'Gasto') {
        gastos += Math.abs(m.amount);
      }
    }

    return {
      ingresos: round2(ingresos),
      retiros: round2(retiros),
      gastos: round2(gastos),
      productosCount,
      productosCosto: round2(productosCosto),
    };
  }, [shift]);

  // Agregar movimiento de dinero
  const handleAddMoneyMovement = async (type: 'Ingreso' | 'Retiro' | 'Gasto', amount: number, description: string) => {
    if (!shift) return;
    const movement: CashMovement = {
      id: `m_${Date.now()}`,
      time: new Date().toLocaleTimeString('es-BO', { hour: '2-digit', minute: '2-digit' }),
      type,
      movementKind: 'dinero',
      description,
      amount: type === 'Ingreso' ? Math.abs(amount) : -Math.abs(amount),
      user: currentUser.name,
    };

    const updatedShift = { ...shift, movements: [...shift.movements, movement] };
    setShift(updatedShift);
    try {
      await shiftService.addMovement(shift.id, movement);
    } catch (e) {
      console.error('Error guardando movimiento en DB:', e);
    }

    auditService.log(
      'MOVIMIENTO_CAJA',
      `${type} manual de ${formatBs(amount)} en ${shift.cashRegister}. Motivo: ${description}`,
      currentUser.name,
      'shift',
      shift.id
    );

    setShowModal(null);
  };

  // Agregar retiro de producto
  const handleAddProductWithdrawal = async (product: Product, quantity: number, reason: string) => {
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
      amount: 0,
      user: currentUser.name,
    };

    const updatedShift = { ...shift, movements: [...shift.movements, movement] };
    setShift(updatedShift);

    try {
      await shiftService.addMovement(shift.id, movement);
    } catch (e) {
      console.error('Error guardando retiro de producto en DB:', e);
    }

    if (onProductWithdrawal) {
      await onProductWithdrawal(product.id, quantity, reason);
    }

    auditService.log(
      'RETIRO_PRODUCTO',
      `Retiro de producto de inventario en ${shift.cashRegister}: ${quantity}x ${product.name} (Valor costo: ${formatBs(totalCostValue)}). Motivo: ${reason}`,
      currentUser.name,
      'product',
      product.id
    );

    setShowModal(null);
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6 bg-[#faf7f5]">
      {/* Encabezado */}
      <div className="bg-white rounded-3xl border border-rose-100 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-brand-500 to-rose-400 text-white flex items-center justify-center shadow-md shadow-brand-500/20 shrink-0">
            <ArrowLeftRight className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-slate-800">Movimientos de Caja & Mercadería</h2>
              {isShiftOpen ? (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  Turno Abierto
                </span>
              ) : (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-slate-100 text-slate-500 border border-slate-200">
                  Caja Cerrada
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Registro independiente de ingresos extras, retiros de dinero, gastos de operación y mermas de productos
            </p>
          </div>
        </div>

        {/* Botones de acción rápida para registrar movimientos */}
        {isShiftOpen && canOperate ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowModal('Ingreso')}
              className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs border border-emerald-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Plus className="w-3.5 h-3.5" />
              Ingreso Dinero
            </button>
            <button
              type="button"
              onClick={() => setShowModal('Retiro')}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-700 font-bold text-xs border border-amber-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Minus className="w-3.5 h-3.5" />
              Retiro Dinero
            </button>
            <button
              type="button"
              onClick={() => setShowModal('Gasto')}
              className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Receipt className="w-3.5 h-3.5" />
              Gasto Efectivo
            </button>
            <button
              type="button"
              onClick={() => setShowModal('Producto')}
              className="px-3.5 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 font-bold text-xs border border-purple-200 transition-all flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <PackageMinus className="w-3.5 h-3.5" />
              Retirar Producto
            </button>
          </div>
        ) : !isShiftOpen ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onNavigateToCash}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-2 cursor-pointer"
            >
              <Vault className="w-4 h-4 text-brand-300" />
              Abrir Turno en Caja
            </button>
          </div>
        ) : null}
      </div>

      {/* Tarjetas de Resumen (Solo para turno activo) */}
      {isShiftOpen && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Ingresos Extras</span>
              <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                <TrendingUp className="w-4 h-4" />
              </div>
            </div>
            <p className="text-lg font-black text-emerald-600 mt-2">{formatBs(metrics.ingresos)}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">Suma al efectivo de caja</p>
          </div>

          <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Retiros de Dinero</span>
              <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <TrendingDown className="w-4 h-4" />
              </div>
            </div>
            <p className="text-lg font-black text-amber-600 mt-2">{formatBs(metrics.retiros)}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">Resta del efectivo de caja</p>
          </div>

          <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Gastos en Efectivo</span>
              <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                <Receipt className="w-4 h-4" />
              </div>
            </div>
            <p className="text-lg font-black text-rose-600 mt-2">{formatBs(metrics.gastos)}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">Gastos del turno</p>
          </div>

          <div className="bg-white rounded-2xl border border-rose-100 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-500">Mermas / Mercadería</span>
              <div className="w-8 h-8 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center">
                <PackageMinus className="w-4 h-4" />
              </div>
            </div>
            <p className="text-lg font-black text-purple-700 mt-2">{metrics.productosCount} u.</p>
            <p className="text-[10px] text-slate-400 mt-0.5">Costo total: {formatBs(metrics.productosCosto)}</p>
          </div>
        </div>
      )}

      {/* Pestañas: Turno Activo vs Historial */}
      <div className="flex items-center gap-2 border-b border-rose-100/80 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('current')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'current'
              ? 'bg-brand-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white'
          }`}
        >
          Movimientos del Turno Activo {shift ? `(${shift.movements.length})` : ''}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'history'
              ? 'bg-brand-500 text-white shadow-sm'
              : 'text-slate-600 hover:text-slate-900 hover:bg-white'
          }`}
        >
          Historial de Turnos Cerrados ({history.length} turnos)
        </button>
      </div>

      {/* Toolbar de Filtros y Búsqueda */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border border-rose-100 shadow-sm">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por descripción, motivo, producto o usuario..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-xs text-slate-700 outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 p-1 bg-white rounded-2xl border border-rose-100 shadow-sm overflow-x-auto">
          {['Todos', 'Ingreso', 'Retiro', 'Gasto', 'Producto'].map((ft) => (
            <button
              key={ft}
              type="button"
              onClick={() => setFilterType(ft)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                filterType === ft
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              {ft === 'Producto' ? 'Mercadería' : ft}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de Movimientos */}
      <div className="bg-white rounded-3xl border border-rose-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-rose-50/50 border-b border-rose-100 text-left text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-5 py-3.5">Hora / Fecha</th>
                <th className="px-5 py-3.5">Tipo</th>
                <th className="px-5 py-3.5">Descripción / Motivo</th>
                <th className="px-5 py-3.5">Usuario</th>
                <th className="px-5 py-3.5 text-right">Importe / Cantidad</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-50">
              {filteredMovements.map((m) => {
                const isProduct = m.movementKind === 'producto';
                const isIngreso = m.type === 'Ingreso' || m.type === 'Fondo inicial';
                const isGasto = m.type === 'Gasto';

                return (
                  <tr key={m.id} className="hover:bg-rose-50/20 transition-colors">
                    <td className="px-5 py-3.5 text-slate-500 font-medium whitespace-nowrap">
                      <div>
                        <span className="font-bold text-slate-700">{m.time}</span>
                        {m.shiftDate && <span className="block text-[10px] text-slate-400">{m.shiftDate}</span>}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-extrabold border ${
                          isProduct
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : isIngreso
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : isGasto
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : 'bg-amber-50 text-amber-700 border-amber-200'
                        }`}
                      >
                        {isProduct ? (
                          <PackageMinus className="w-3 h-3" />
                        ) : isIngreso ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : isGasto ? (
                          <Receipt className="w-3 h-3" />
                        ) : (
                          <TrendingDown className="w-3 h-3" />
                        )}
                        {isProduct ? 'Retiro Producto' : m.type}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-700 max-w-md">
                      <p className="truncate">{m.description}</p>
                      {m.shiftRegister && (
                        <p className="text-[10px] text-slate-400 mt-0.5">Caja: {m.shiftRegister}</p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600 font-semibold whitespace-nowrap">
                      {m.user}
                    </td>
                    <td className="px-5 py-3.5 text-right font-extrabold whitespace-nowrap">
                      {isProduct ? (
                        <span className="text-purple-700 font-bold">
                          {m.quantity} u.
                          {m.productCost ? (
                            <span className="block text-[10px] text-slate-400 font-normal">
                              Costo: {formatBs(round2((m.productCost || 0) * (m.quantity || 1)))}
                            </span>
                          ) : null}
                        </span>
                      ) : isIngreso ? (
                        <span className="text-emerald-600 font-black">+{formatBs(Math.abs(m.amount))}</span>
                      ) : (
                        <span className="text-rose-600 font-black">-{formatBs(Math.abs(m.amount))}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {filteredMovements.length === 0 && (
          <div className="text-center py-12 text-slate-400 text-xs">
            {activeTab === 'current'
              ? isShiftOpen
                ? 'No hay movimientos registrados en el turno activo.'
                : 'No hay turno abierto. Abre un turno en el módulo de Arqueo para registrar movimientos.'
              : 'No se encontraron movimientos en el historial que coincidan con la búsqueda.'}
          </div>
        )}
      </div>

      {/* Modal de Registro de Movimiento */}
      {showModal && (
        <MovementModal
          type={showModal}
          products={products}
          onClose={() => setShowModal(null)}
          onAddMovement={handleAddMoneyMovement}
          onAddProductWithdrawal={handleAddProductWithdrawal}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Modal de Creación de Movimiento (Dinero o Producto)
// ─────────────────────────────────────────────────────────────────────────────
function MovementModal({
  type,
  products,
  onClose,
  onAddMovement,
  onAddProductWithdrawal,
}: {
  type: 'Ingreso' | 'Retiro' | 'Gasto' | 'Producto';
  products: Product[];
  onClose: () => void;
  onAddMovement: (type: 'Ingreso' | 'Retiro' | 'Gasto', amount: number, description: string) => void;
  onAddProductWithdrawal: (product: Product, quantity: number, reason: string) => void;
}) {
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');

  // Para retiro de producto
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id || '');
  const [productQty, setProductQty] = useState('1');
  const [productReason, setProductReason] = useState('Merma / Dañado');

  const selectedProduct = products.find((p) => p.id === selectedProductId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (type === 'Producto') {
      if (!selectedProduct) {
        alert('Por favor selecciona un producto.');
        return;
      }
      const qty = parseInt(productQty, 10);
      if (isNaN(qty) || qty <= 0) {
        alert('Ingresa una cantidad válida a retirar.');
        return;
      }
      if (qty > selectedProduct.stock) {
        alert(`Stock insuficiente. Solo hay ${selectedProduct.stock} unidades en almacén.`);
        return;
      }
      onAddProductWithdrawal(selectedProduct, qty, productReason);
      return;
    }

    const n = parseFloat(amount);
    if (isNaN(n) || n <= 0) {
      alert('Ingresa un monto válido mayor a 0 Bs.');
      return;
    }
    if (!description.trim()) {
      alert('Ingresa un motivo o descripción obligatoria para la auditoría.');
      return;
    }
    onAddMovement(type, n, description.trim());
  };

  const title =
    type === 'Ingreso'
      ? 'Ingreso de Dinero a Caja'
      : type === 'Retiro'
      ? 'Retiro de Efectivo de Caja'
      : type === 'Gasto'
      ? 'Registro de Gasto Diario'
      : 'Retiro de Producto (Merma / Muestra)';

  const subtitle =
    type === 'Ingreso'
      ? 'Aporte de cambio adicional o fondo operativo'
      : type === 'Retiro'
      ? 'Retiro parcial de caja hacia custodia segura'
      : type === 'Gasto'
      ? 'Pago en efectivo de compras menores, insumos o servicios'
      : 'Baja física de inventario por rotura, vencimiento o degustación';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl space-y-4 border border-rose-100">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-800">{title}</h3>
            <p className="text-xs text-slate-400 mt-0.5">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {type === 'Producto' ? (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Producto a retirar</label>
                <select
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400 cursor-pointer"
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} (Stock actual: {p.stock} u. · Costo: {formatBs(p.cost || 0)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Cantidad (u.)</label>
                  <input
                    type="number"
                    min="1"
                    max={selectedProduct?.stock || 9999}
                    value={productQty}
                    onChange={(e) => setProductQty(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Motivo de la baja</label>
                  <select
                    value={productReason}
                    onChange={(e) => setProductReason(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-brand-400 cursor-pointer"
                  >
                    <option value="Merma / Dañado">Merma / Dañado</option>
                    <option value="Vencimiento">Vencimiento</option>
                    <option value="Degustación / Muestra">Degustación / Muestra</option>
                    <option value="Consumo del Personal">Consumo del Personal</option>
                    <option value="Ajuste de inventario">Ajuste de inventario</option>
                  </select>
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Monto en Bolivianos (Bs)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">Bs</span>
                  <input
                    type="number"
                    step="0.10"
                    min="0.10"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-400"
                    autoFocus
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Motivo / Glosa detallada</label>
                <textarea
                  rows={3}
                  placeholder="Ej: Pago de taxi para traslado de mercadería, compra de servilletas, etc."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-brand-400 resize-none"
                />
              </div>
            </>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-brand-500 to-rose-500 hover:from-brand-600 hover:to-rose-600 text-white text-xs font-bold shadow-md shadow-brand-500/20 transition-all cursor-pointer"
            >
              Confirmar Registro
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
