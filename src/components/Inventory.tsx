import { useState, useMemo } from 'react';
import {
  Search,
  Plus,
  Minus,
  X,
  AlertTriangle,
  Package,
  TrendingUp,
  TrendingDown,
  Boxes,
  Truck,
  FolderPlus,
  DollarSign,
  Info,
  Edit3,
  Trash2,
} from 'lucide-react';
import type { Product, Category, StockStatus } from '@/types';
import { CATEGORIES as DEFAULT_CATEGORIES, CATEGORY_COLORS } from '@/constants';
import { formatBs } from '@/utils/currency';
import { productService } from '@/services/productService';

interface InventoryProps {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  currentUser?: { name: string; username: string } | null;
  categories?: string[];
  onAddCategory?: (cat: string) => Promise<void>;
}

function isUnlimitedProduct(p: Product): boolean {
  return Boolean(p.isService || p.category === 'Servicios' || p.id.startsWith('SERV-IMP-'));
}

function getStockStatus(p: Product): StockStatus {
  if (isUnlimitedProduct(p)) return 'Normal';
  if (p.stock <= 0) return 'Agotado';
  if (p.stock < p.minStock) return 'Bajo stock';
  return 'Normal';
}

const STATUS_BADGE: Record<StockStatus, string> = {
  Normal: 'bg-emerald-100 text-emerald-700 border-emerald-200',
  'Bajo stock': 'bg-orange-100 text-orange-700 border-orange-200',
  Agotado: 'bg-red-100 text-red-700 border-red-200',
};

export function Inventory({
  products,
  setProducts,
  currentUser,
  categories: propCategories,
  onAddCategory,
}: InventoryProps) {
  const [search, setSearch] = useState('');
  const [filterCategory, setFilterCategory] = useState('Todas');
  const [filterStatus, setFilterStatus] = useState<StockStatus | 'Todos'>('Todos');
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [replenishModalOpen, setReplenishModalOpen] = useState(false);
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [selectedProductForReplenish, setSelectedProductForReplenish] = useState<Product | null>(null);

  const [adjustingProduct, setAdjustingProduct] = useState<Product | null>(null);
  const [adjustQty, setAdjustQty] = useState(1);
  const [adjustType, setAdjustType] = useState<'in' | 'out'>('in');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);

  const activeCategories = propCategories && propCategories.length > 0 ? propCategories : DEFAULT_CATEGORIES;

  const filtered = useMemo(() => {
    return products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        p.sku.toLowerCase().includes(search.toLowerCase()) ||
        p.barcode.includes(search);
      const matchesCat = filterCategory === 'Todas' || p.category === filterCategory;
      const matchesStatus = filterStatus === 'Todos' || getStockStatus(p) === filterStatus;
      return matchesSearch && matchesCat && matchesStatus;
    });
  }, [products, search, filterCategory, filterStatus]);

  const stats = useMemo(() => {
    const totalProducts = products.length;
    const physical = products.filter((p) => !isUnlimitedProduct(p));
    const lowStock = physical.filter((p) => p.stock > 0 && p.stock < p.minStock).length;
    const outOfStock = physical.filter((p) => p.stock <= 0).length;
    const totalValue = physical.reduce((s, p) => s + p.cost * p.stock, 0);
    return { totalProducts, lowStock, outOfStock, totalValue };
  }, [products]);

  const adjustStock = () => {
    if (!adjustingProduct) return;
    const delta = adjustType === 'in' ? adjustQty : -adjustQty;
    setProducts((prev) =>
      prev.map((p) =>
        p.id === adjustingProduct.id
          ? { ...p, stock: Math.max(0, p.stock + delta) }
          : p
      )
    );
    setAdjustingProduct(null);
    setAdjustQty(1);
    setAdjustType('in');
  };

  const handleOpenReplenish = (product?: Product) => {
    setSelectedProductForReplenish(product || null);
    setReplenishModalOpen(true);
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      {/* Stat cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <StatCard icon={Boxes} label="Total productos" value={String(stats.totalProducts)} color="bg-sky-50 text-sky-600" />
        <StatCard icon={TrendingDown} label="Bajo stock" value={String(stats.lowStock)} color="bg-orange-50 text-orange-600" />
        <StatCard icon={AlertTriangle} label="Agotados" value={String(stats.outOfStock)} color="bg-red-50 text-red-600" />
        <StatCard icon={TrendingUp} label="Valor inventario (Bs)" value={formatBs(stats.totalValue, 0)} color="bg-emerald-50 text-emerald-600" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col xl:flex-row gap-3 mb-4">
        <div className="flex-1 flex items-center gap-3 px-4 py-2.5 rounded-xl bg-white border border-slate-200 focus-within:ring-2 focus-within:ring-brand-200 transition-all">
          <Search className="w-5 h-5 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por nombre o SKU..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 outline-none cursor-pointer focus:ring-2 focus:ring-brand-200"
          >
            <option>Todas</option>
            {activeCategories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>

          <button
            onClick={() => setCategoryModalOpen(true)}
            title="Añadir nueva categoría"
            className="px-3 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-600 hover:text-brand-600 hover:border-brand-200 text-sm font-semibold transition-all flex items-center gap-1.5"
          >
            <FolderPlus className="w-4 h-4 text-brand-500" />
            <span className="hidden sm:inline">+ Categoría</span>
          </button>

          <select
            value={filterStatus}
            onChange={(e) => setFilterStatus(e.target.value as StockStatus | 'Todos')}
            className="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-700 outline-none cursor-pointer focus:ring-2 focus:ring-brand-200"
          >
            <option>Todos</option>
            <option>Normal</option>
            <option>Bajo stock</option>
            <option>Agotado</option>
          </select>

          <button
            onClick={() => handleOpenReplenish()}
            className="px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm shadow-md shadow-emerald-200 hover:bg-emerald-700 transition-all flex items-center gap-2 whitespace-nowrap"
          >
            <Truck className="w-4 h-4" />
            Ingresar Stock / Precios
          </button>

          <button
            onClick={() => setAddModalOpen(true)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 text-white font-semibold text-sm shadow-md shadow-brand-200 hover:from-brand-600 hover:to-brand-700 transition-all flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Nuevo producto
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">Producto</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3 text-right">Costo compra</th>
                <th className="px-4 py-3 text-right">Precio venta</th>
                <th className="px-4 py-3 text-center">Stock</th>
                <th className="px-4 py-3 text-center">Mín.</th>
                <th className="px-4 py-3 text-center">Estado</th>
                <th className="px-4 py-3 text-center">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p, i) => {
                const unlimited = isUnlimitedProduct(p);
                const status = getStockStatus(p);
                const catClass = CATEGORY_COLORS[p.category] || 'bg-slate-50 text-slate-700 border-slate-200';
                return (
                  <tr
                    key={p.id}
                    className={`border-b border-slate-100 hover:bg-slate-50/50 transition-colors ${i % 2 === 1 ? 'bg-slate-50/30' : ''}`}
                  >
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.sku}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className={`w-9 h-9 rounded-lg ${p.color} flex items-center justify-center text-lg shrink-0`}>
                          {p.emoji}
                        </div>
                        <div>
                          <p className="font-semibold text-slate-800">{p.name}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${catClass}`}>
                        {p.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right text-slate-600 font-medium">{formatBs(p.cost)}</td>
                    <td className="px-4 py-3 text-right text-slate-800 font-bold">{formatBs(p.price)}</td>
                    <td className="px-4 py-3 text-center">
                      {unlimited ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200 whitespace-nowrap">
                          Stock sin límite
                        </span>
                      ) : (
                        <span className={`font-bold ${status === 'Agotado' ? 'text-red-500' : status === 'Bajo stock' ? 'text-orange-500' : 'text-slate-700'}`}>
                          {p.stock}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center text-slate-400">{unlimited ? '—' : p.minStock}</td>
                    <td className="px-4 py-3 text-center">
                      <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${STATUS_BADGE[status]}`}>
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-center gap-1.5">
                        {!unlimited && (
                          <>
                            <button
                              onClick={() => {
                                setAdjustingProduct(p);
                                setAdjustType('in');
                                setAdjustQty(1);
                              }}
                              className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                              title="Ajuste rápido (+)"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => {
                                setAdjustingProduct(p);
                                setAdjustType('out');
                                setAdjustQty(1);
                              }}
                              className="w-7 h-7 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                              title="Ajuste rápido (-)"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          onClick={() => setEditingProduct(p)}
                          className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 hover:bg-sky-100 flex items-center justify-center transition-colors cursor-pointer"
                          title="Editar producto o servicio"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => setDeletingProduct(p)}
                          className="w-7 h-7 rounded-lg bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center transition-colors cursor-pointer"
                          title="Eliminar producto (no afecta ventas pasadas)"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-slate-400 gap-2">
            <Package className="w-10 h-10 opacity-40" />
            <p className="text-sm">No se encontraron productos</p>
          </div>
        )}
      </div>

      {/* Add Product Modal */}
      {addModalOpen && (
        <AddProductModal
          categories={activeCategories}
          onOpenNewCategory={() => setCategoryModalOpen(true)}
          onClose={() => setAddModalOpen(false)}
          onAdd={(product) => {
            setProducts((prev) => [product, ...prev]);
            setAddModalOpen(false);
          }}
        />
      )}

      {/* Replenish Stock / Price Change Modal */}
      {replenishModalOpen && (
        <ReplenishStockModal
          products={products}
          selectedProduct={selectedProductForReplenish}
          currentUser={currentUser}
          onClose={() => {
            setReplenishModalOpen(false);
            setSelectedProductForReplenish(null);
          }}
          onSuccess={(updatedList) => {
            setProducts((prev) => {
              const map = new Map(prev.map((p) => [p.id, p]));
              if (Array.isArray(updatedList)) {
                for (const u of updatedList) {
                  if (u && u.id) map.set(u.id, u);
                }
              } else if (updatedList && (updatedList as Product).id) {
                map.set((updatedList as Product).id, updatedList as Product);
              }
              return Array.from(map.values());
            });
            setReplenishModalOpen(false);
            setSelectedProductForReplenish(null);
          }}
        />
      )}

      {/* New Category Modal */}
      {categoryModalOpen && (
        <NewCategoryModal
          onClose={() => setCategoryModalOpen(false)}
          onAdd={async (catName) => {
            if (onAddCategory) {
              await onAddCategory(catName);
            } else {
              await productService.addCategory(catName);
            }
            setCategoryModalOpen(false);
          }}
        />
      )}

      {/* Quick Adjust Stock Modal */}
      {adjustingProduct && (
        <AdjustStockModal
          product={adjustingProduct}
          type={adjustType}
          setType={setAdjustType}
          qty={adjustQty}
          setQty={setAdjustQty}
          onConfirm={adjustStock}
          onClose={() => setAdjustingProduct(null)}
        />
      )}

      {/* Edit Product Modal */}
      {editingProduct && (
        <EditProductModal
          product={editingProduct}
          categories={activeCategories}
          onOpenNewCategory={() => setCategoryModalOpen(true)}
          onClose={() => setEditingProduct(null)}
          onSave={(updated) => {
            setProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
            setEditingProduct(null);
          }}
        />
      )}

      {/* Delete Product Confirmation Modal */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 animate-fade-in p-4 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-800">¿Eliminar producto?</h3>
                <p className="text-xs text-slate-500">Se quitará del catálogo actual de inventario y POS.</p>
              </div>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center gap-3">
              <div className={`w-10 h-10 rounded-xl ${deletingProduct.color} flex items-center justify-center text-xl shrink-0`}>
                {deletingProduct.emoji}
              </div>
              <div className="min-w-0">
                <p className="font-bold text-sm text-slate-800 truncate">{deletingProduct.name}</p>
                <p className="text-xs text-slate-500">SKU: {deletingProduct.sku} · {formatBs(deletingProduct.price)}</p>
              </div>
            </div>

            <p className="text-xs text-slate-500 bg-emerald-50 border border-emerald-100 text-emerald-800 rounded-xl p-3">
              Las ventas y arqueos realizados anteriormente conservarán intacto su historial y montos.
            </p>

            <div className="flex gap-3 pt-1">
              <button
                type="button"
                onClick={() => setDeletingProduct(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 font-semibold text-sm hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = deletingProduct.id;
                  setProducts((prev) => prev.filter((p) => p.id !== id));
                  setDeletingProduct(null);
                }}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm shadow transition-colors cursor-pointer"
              >
                Eliminar producto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: typeof Package; label: string; value: string; color: string }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 flex items-center gap-4">
      <div className={`w-12 h-12 rounded-xl ${color} flex items-center justify-center shrink-0`}>
        <Icon className="w-6 h-6" />
      </div>
      <div>
        <p className="text-xs text-slate-400 font-medium">{label}</p>
        <p className="text-xl font-bold text-slate-800">{value}</p>
      </div>
    </div>
  );
}

/* =========================================================================
   REPLENISH STOCK MODAL (Entrada de múltiples productos con cambio de precios)
   ========================================================================= */
interface ReplenishItemRow {
  rowId: string;
  productId: string;
  quantity: number;
  cost: number;
  price: number;
}

interface ReplenishStockModalProps {
  products: Product[];
  selectedProduct: Product | null;
  currentUser?: { name: string; username: string } | null;
  onClose: () => void;
  onSuccess: (updatedProducts: Product[]) => void;
}

function ReplenishStockModal({
  products,
  selectedProduct,
  currentUser,
  onClose,
  onSuccess,
}: ReplenishStockModalProps) {
  const initialProduct = selectedProduct || products[0];

  const [rows, setRows] = useState<ReplenishItemRow[]>([
    {
      rowId: `row-${Date.now()}`,
      productId: initialProduct?.id ?? '',
      quantity: 10,
      cost: initialProduct?.cost ?? 1,
      price: initialProduct?.price ?? 2,
    },
  ]);

  const [provider, setProvider] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [saving, setSaving] = useState(false);

  const handleAddRow = () => {
    // Escoger un producto que aún no esté en la lista o el primero
    const unused = products.find((p) => !rows.some((r) => r.productId === p.id)) || products[0];
    if (!unused) return;
    setRows((prev) => [
      ...prev,
      {
        rowId: `row-${Date.now()}-${Math.random()}`,
        productId: unused.id,
        quantity: 10,
        cost: unused.cost || 1,
        price: unused.price || 2,
      },
    ]);
  };

  const handleRemoveRow = (rowId: string) => {
    if (rows.length <= 1) return;
    setRows((prev) => prev.filter((r) => r.rowId !== rowId));
  };

  const handleRowChange = (rowId: string, field: keyof ReplenishItemRow, value: any) => {
    setRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r;
        if (field === 'productId') {
          const prod = products.find((p) => p.id === value);
          return {
            ...r,
            productId: value,
            cost: prod?.cost || 1,
            price: prod?.price || 2,
          };
        }
        return { ...r, [field]: value };
      })
    );
  };

  // Cálculos consolidados del lote
  const totalUnits = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
  const totalInvestment = rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.cost) || 0), 0);
  const totalSalesExpected = rows.reduce((s, r) => s + (Number(r.quantity) || 0) * (Number(r.price) || 0), 0);
  const totalProfitExpected = totalSalesExpected - totalInvestment;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rows.length === 0 || rows.some((r) => !r.productId || r.quantity <= 0)) {
      alert('Por favor verifica que todos los productos tengan cantidad mayor a 0.');
      return;
    }

    setSaving(true);
    try {
      const batchPayload = rows.map((r) => ({
        productId: r.productId,
        quantityToAdd: Number(r.quantity) || 0,
        newCost: Number(r.cost) || 0,
        newPrice: Number(r.price) || 0,
      }));

      const updated = await productService.replenishBatch(
        batchPayload,
        provider.trim() || undefined,
        note.trim() || undefined,
        currentUser?.name || 'Administrador'
      );

      onSuccess(updated);
    } catch (err) {
      console.error('Error reabasteciendo stock:', err);
      alert('Ocurrió un error al registrar el ingreso de stock.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm animate-fade-in p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl animate-scale-in max-h-[92vh] flex flex-col overflow-hidden border border-rose-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-rose-100 flex items-center justify-between bg-white shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Truck className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800">Ingreso de Mercadería (Múltiples Dulces)</h3>
              <p className="text-xs text-slate-400">Reabastece varios productos a la vez y ajusta precios de costo y venta</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-xl hover:bg-rose-50 flex items-center justify-center text-slate-400"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-5 overflow-y-auto flex-1">
          {/* Invoice and Provider general details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-rose-50/20 border border-rose-100/70">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Proveedor / Distribuidora
              </label>
              <input
                type="text"
                value={provider}
                onChange={(e) => setProvider(e.target.value)}
                placeholder="Ej: Arcor Bolivia / Distribuidora Tiquipaya"
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-rose-100 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Nro. Factura / Comprobante
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej: Factura 8421 / Lote #12"
                className="w-full px-3.5 py-2 rounded-xl bg-white border border-rose-100 text-xs text-slate-800 outline-none focus:ring-2 focus:ring-emerald-200"
              />
            </div>
          </div>

          {/* Product Items Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Productos a ingresar ({rows.length})
              </p>
              <button
                type="button"
                onClick={handleAddRow}
                className="px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-bold flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Añadir otro dulce
              </button>
            </div>

            <div className="space-y-3">
              {rows.map((row, idx) => {
                const prod = products.find((p) => p.id === row.productId);
                const margin = row.price - row.cost;
                const marginPct = row.price > 0 ? ((margin / row.price) * 100).toFixed(0) : '0';

                return (
                  <div
                    key={row.rowId}
                    className="p-3.5 rounded-2xl bg-white border border-rose-100 shadow-sm space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-400">#{idx + 1}</span>
                      <select
                        value={row.productId}
                        onChange={(e) => handleRowChange(row.rowId, 'productId', e.target.value)}
                        className="flex-1 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-800 font-bold outline-none cursor-pointer"
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.emoji} {p.name} ({p.sku}) · Stock actual: {p.stock} u.
                          </option>
                        ))}
                      </select>

                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(row.rowId)}
                          className="w-7 h-7 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center transition-colors"
                          title="Quitar dulce de este lote"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          Cantidad (+ u.)
                        </label>
                        <input
                          type="number"
                          min="1"
                          required
                          value={row.quantity || ''}
                          onChange={(e) =>
                            handleRowChange(row.rowId, 'quantity', parseInt(e.target.value) || 0)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-emerald-50/50 border border-emerald-200 text-xs font-bold text-emerald-800 outline-none"
                          placeholder="10"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          Nuevo Costo (Bs)
                        </label>
                        <input
                          type="number"
                          step="0.10"
                          min="0"
                          required
                          value={row.cost || ''}
                          onChange={(e) =>
                            handleRowChange(row.rowId, 'cost', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs font-semibold text-slate-800 outline-none"
                          placeholder="0.00"
                        />
                      </div>

                      <div>
                        <label className="text-[11px] font-bold text-slate-500 block mb-1">
                          Nuevo Precio (Bs)
                        </label>
                        <input
                          type="number"
                          step="0.10"
                          min="0"
                          required
                          value={row.price || ''}
                          onChange={(e) =>
                            handleRowChange(row.rowId, 'price', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2.5 py-1.5 rounded-xl bg-pink-50/50 border border-pink-200 text-xs font-bold text-brand-700 outline-none"
                          placeholder="0.00"
                        />
                      </div>

                      <div className="flex flex-col justify-end">
                        <div className="px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between text-[11px]">
                          <span className="text-slate-400">Margen:</span>
                          <span className="font-bold text-emerald-700">{marginPct}%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Batch Financial Summary Box */}
          <div className="p-4 rounded-2xl bg-emerald-50/60 border border-emerald-200/70 space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-emerald-950">
              <span className="flex items-center gap-1.5">
                <TrendingUp className="w-4 h-4 text-emerald-600" />
                Resumen del lote ingresado:
              </span>
              <span>{totalUnits} unidades en total</span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-xs pt-1 border-t border-emerald-200/50 text-slate-600">
              <div>
                <span className="block text-[11px] text-slate-400">Inversión compra:</span>
                <span className="font-bold text-slate-800">{formatBs(totalInvestment)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-400">Venta proyectada:</span>
                <span className="font-bold text-emerald-700">{formatBs(totalSalesExpected)}</span>
              </div>
              <div>
                <span className="block text-[11px] text-slate-400">Ganancia esperada:</span>
                <span className="font-bold text-brand-700">{formatBs(totalProfitExpected)}</span>
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-xs hover:bg-slate-200 transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving || totalUnits <= 0}
              className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-emerald-600 text-white font-bold text-xs shadow-md shadow-emerald-200 hover:from-emerald-600 hover:to-emerald-700 transition-all disabled:opacity-40 flex items-center justify-center gap-2"
            >
              <Truck className="w-4 h-4" />
              {saving ? 'Guardando ingreso...' : `Confirmar Ingreso (${totalUnits} u.)`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   NEW CATEGORY MODAL
   ========================================================================= */
function NewCategoryModal({
  onClose,
  onAdd,
}: {
  onClose: () => void;
  onAdd: (cat: string) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setLoading(true);
    try {
      await onAdd(name.trim());
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm animate-fade-in p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm animate-scale-in overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center">
              <FolderPlus className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-slate-800">Nueva Categoría</h3>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <FormField label="Nombre de la categoría">
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Galletas, Paletas, Bebidas frías..."
              className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
            />
          </FormField>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading || !name.trim()}
              className="flex-1 py-2.5 rounded-xl bg-brand-600 text-white font-bold shadow hover:bg-brand-700 disabled:opacity-50"
            >
              {loading ? 'Guardando...' : 'Crear'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* =========================================================================
   ADD PRODUCT MODAL
   ========================================================================= */
interface AddProductModalProps {
  categories: string[];
  onOpenNewCategory: () => void;
  onClose: () => void;
  onAdd: (product: Product) => void;
}

function AddProductModal({ categories, onOpenNewCategory, onClose, onAdd }: AddProductModalProps) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>(categories[0] || 'Chocolates');
  const [cost, setCost] = useState('');
  const [price, setPrice] = useState('');
  const [stock, setStock] = useState('');
  const [minStock, setMinStock] = useState('5');
  const [emoji, setEmoji] = useState('🍬');
  const [isService, setIsService] = useState(category === 'Servicios');

  const EMOJI_OPTIONS = [
    // Golosinas, chocolates y repostería
    '🍫', '🍬', '🍭', '🐻', '🍩', '🍪', '🧇', '🍰', '🧁', '🍦', '🍧', '🍨', '🎂', '🥧', '🍮', '🍿',
    // Bebidas frías y calientes
    '🥤', '🧃', '🧋', '☕', '🍵', '🥛', '🍼', '💧', '🧊',
    // Frutas y frutos secos
    '🍓', '🍒', '🍎', '🍇', '🍉', '🍌', '🍍', '🥭', '🍑', '🍋', '🍊', '🍏', '🥜', '🌰', '🥥', '🍯',
    // Panadería y snacks salados
    '🥨', '🥐', '🥯', '🥞', '🍞',
    // Servicios, impresiones y papelería
    '📄', '📃', '📑', '🖨️', '📋', '📁', '📂', '📦', '🎁', '🛍️', '🎨', '✏️', '🖊️', '🖋️', '📎', '✂️', '🏷️', '🔖', '⭐', '✨', '🎉'
  ];

  const handleSubmit = () => {
    const id = `p${Date.now()}`;
    const sku = category.substring(0, 2).toUpperCase() + '-' + String(Math.floor(Math.random() * 900) + 100);
    onAdd({
      id,
      name,
      sku,
      barcode: String(Date.now()).slice(-8),
      category,
      cost: parseFloat(cost) || 0,
      price: parseFloat(price) || 0,
      stock: isService ? 999999 : (parseInt(stock) || 0),
      minStock: isService ? 0 : (parseInt(minStock) || 0),
      emoji,
      color: 'bg-slate-50',
      isService,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 animate-fade-in p-4 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg animate-scale-in max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-brand-50 flex items-center justify-center">
              <Plus className="w-5 h-5 text-brand-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-800">Añadir producto</h3>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <FormField label="Nombre del producto">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Chocolate con leche 100g"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
            />
          </FormField>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Categoría">
              <div className="flex gap-1.5">
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    setCategory(nextCat);
                    if (nextCat === 'Servicios') setIsService(true);
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200 cursor-pointer"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onOpenNewCategory}
                  title="Nueva categoría"
                  className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-brand-600 text-xs font-bold"
                >
                  +
                </button>
              </div>
            </FormField>

            <FormField label="Icono">
              <div className="flex gap-1.5 flex-wrap max-h-36 overflow-y-auto p-1.5 bg-slate-50 rounded-xl border border-slate-200">
                {EMOJI_OPTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => setEmoji(e)}
                    className={`w-8 h-8 rounded-lg text-base flex items-center justify-center transition-all ${
                      emoji === e ? 'bg-brand-100 ring-2 ring-brand-400 shadow-sm' : 'bg-white hover:bg-slate-100'
                    }`}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Precio de compra inicial (Bs)">
              <input
                type="number"
                step="0.10"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="1.00"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </FormField>
            <FormField label="Precio de venta inicial (Bs)">
              <input
                type="number"
                step="0.10"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="2.00"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 cursor-pointer">
            <input
              type="checkbox"
              checked={isService}
              onChange={(e) => setIsService(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600"
            />
            <div>
              <p className="text-xs font-bold text-indigo-900">Servicio / Stock sin límite</p>
              <p className="text-[11px] text-indigo-700">Ideal para impresiones o servicios que no agotan inventario.</p>
            </div>
          </label>

          {!isService && (
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Stock inicial (unidades)">
                <input
                  type="number"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  placeholder="0"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
                />
              </FormField>
              <FormField label="Alerta stock mínimo">
                <input
                  type="number"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  placeholder="5"
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
                />
              </FormField>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex gap-3 sticky bottom-0 bg-white">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200 transition-colors">
            Cancelar
          </button>
          <button
            onClick={handleSubmit}
            disabled={!name || !price}
            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 text-white font-bold shadow-lg shadow-brand-200 hover:from-brand-600 hover:to-brand-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Guardar producto
          </button>
        </div>
      </div>
    </div>
  );
}

function FormField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

/* =========================================================================
   EDIT PRODUCT MODAL
   ========================================================================= */
interface EditProductModalProps {
  product: Product;
  categories: string[];
  onOpenNewCategory: () => void;
  onClose: () => void;
  onSave: (updated: Product) => void;
}

function EditProductModal({ product, categories, onOpenNewCategory, onClose, onSave }: EditProductModalProps) {
  const [name, setName] = useState(product.name);
  const [sku, setSku] = useState(product.sku);
  const [category, setCategory] = useState<Category>(product.category);
  const [cost, setCost] = useState(String(product.cost));
  const [price, setPrice] = useState(String(product.price));
  const [isService, setIsService] = useState(isUnlimitedProduct(product));
  const [stock, setStock] = useState(String(isUnlimitedProduct(product) ? 0 : product.stock));
  const [minStock, setMinStock] = useState(String(product.minStock));
  const [emoji, setEmoji] = useState(product.emoji || '🍬');

  const EMOJI_OPTIONS = [
    '🍫', '🍬', '🍭', '🐻', '🍩', '🍪', '🧇', '🍰', '🧁', '🍦', '🍧', '🍨', '🎂', '🥧', '🍮', '🍿',
    '🥤', '🧃', '🧋', '☕', '🍵', '🥛', '🍼', '💧', '🧊',
    '🍓', '🍒', '🍎', '🍇', '🍉', '🍌', '🍍', '🥭', '🍑', '🍋', '🍊', '🍏', '🥜', '🌰', '🥥', '🍯',
    '🥨', '🥐', '🥯', '🥞', '🍞',
    '📄', '📃', '📑', '🖨️', '📋', '📁', '📂', '📦', '🎁', '🛍️', '🎨', '✏️', '🖊️', '🖋️', '📎', '✂️', '🏷️', '🔖', '⭐', '✨', '🎉'
  ];

  const handleSubmit = () => {
    if (!name.trim()) return;
    onSave({
      ...product,
      name: name.trim(),
      sku: sku.trim() || product.sku,
      category,
      cost: Math.max(0, parseFloat(cost) || 0),
      price: Math.max(0, parseFloat(price) || 0),
      stock: isService ? 999999 : Math.max(0, parseFloat(stock) || 0),
      minStock: isService ? 0 : Math.max(0, parseFloat(minStock) || 0),
      emoji,
      isService,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 animate-fade-in p-4 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg animate-scale-in max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 flex items-center justify-center">
              <Edit3 className="w-5 h-5 text-sky-600" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-800">Editar producto / servicio</h3>
              <p className="text-xs text-slate-400">Los cambios no modifican ventas ya realizadas</p>
            </div>
          </div>
          <button onClick={onClose} className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <FormField label="Nombre">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
                />
              </FormField>
            </div>
            <FormField label="SKU">
              <input
                type="text"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Categoría">
              <div className="flex gap-1.5">
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200 cursor-pointer"
                >
                  {categories.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                  {!categories.includes(category) && <option value={category}>{category}</option>}
                </select>
                <button
                  type="button"
                  onClick={onOpenNewCategory}
                  title="Nueva categoría"
                  className="px-2.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-brand-600 text-xs font-bold"
                >
                  +
                </button>
              </div>
            </FormField>

            <FormField label="Icono">
              <div className="flex gap-1.5 flex-wrap max-h-32 overflow-y-auto p-1.5 bg-slate-50 rounded-xl border border-slate-200">
                {EMOJI_OPTIONS.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => setEmoji(e)}
                    className={`w-8 h-8 rounded-lg text-base flex items-center justify-center transition-all ${
                      emoji === e ? 'bg-brand-100 ring-2 ring-brand-400 shadow-sm' : 'bg-white hover:bg-slate-100'
                    }`}
                  >
                    {e}
                  </button>
                ))}
              </div>
            </FormField>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <FormField label="Costo de compra (Bs)">
              <input
                type="number"
                step="0.10"
                min="0"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </FormField>
            <FormField label="Precio de venta (Bs)">
              <input
                type="number"
                step="0.10"
                min="0"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm font-bold text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-indigo-50/70 border border-indigo-100 cursor-pointer">
            <input
              type="checkbox"
              checked={isService}
              onChange={(e) => setIsService(e.target.checked)}
              className="w-4 h-4 rounded text-indigo-600"
            />
            <div>
              <p className="text-xs font-bold text-indigo-900">Servicio / Stock sin límite</p>
              <p className="text-[11px] text-indigo-700">Mostrar como "Stock sin límite" y no descontar unidades.</p>
            </div>
          </label>

          {!isService && (
            <div className="grid grid-cols-2 gap-4">
              <FormField label="Stock actual">
                <input
                  type="number"
                  min="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
                />
              </FormField>
              <FormField label="Stock mínimo">
                <input
                  type="number"
                  min="0"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
                />
              </FormField>
            </div>
          )}
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex gap-3 sticky bottom-0 bg-white">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200 transition-colors cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={!name.trim() || !price}
            className="flex-1 py-3 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 text-white font-bold shadow-lg shadow-brand-200 hover:from-brand-600 hover:to-brand-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
          >
            Guardar cambios
          </button>
        </div>
      </div>
    </div>
  );
}

function AdjustStockModal({ product, type, setType, qty, setQty, onConfirm, onClose }: {
  product: Product;
  type: 'in' | 'out';
  setType: (t: 'in' | 'out') => void;
  qty: number;
  setQty: (n: number) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const newStock = type === 'in' ? product.stock + qty : Math.max(0, product.stock - qty);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 animate-fade-in p-4 backdrop-blur-sm">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm animate-scale-in">
        <div className="px-6 py-5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-lg font-bold text-slate-800">Ajuste rápido de stock</h3>
          <button onClick={onClose} className="w-9 h-9 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400 hover:text-slate-600 transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5">
          <div className="flex items-center gap-3 p-3 rounded-xl bg-slate-50">
            <div className={`w-12 h-12 rounded-xl ${product.color} flex items-center justify-center text-2xl`}>
              {product.emoji}
            </div>
            <div>
              <p className="font-semibold text-slate-800">{product.name}</p>
              <p className="text-xs text-slate-400">Stock actual: <span className="font-bold text-slate-600">{product.stock}</span> unidades</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() => setType('in')}
              className={`py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all ${
                type === 'in' ? 'bg-emerald-500 text-white shadow-lg shadow-emerald-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <TrendingUp className="w-4 h-4" />
              Entrada
            </button>
            <button
              onClick={() => setType('out')}
              className={`py-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-2 transition-all ${
                type === 'out' ? 'bg-red-500 text-white shadow-lg shadow-red-200' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <TrendingDown className="w-4 h-4" />
              Salida
            </button>
          </div>

          <div>
            <label className="block text-sm font-semibold text-slate-700 mb-1.5">Cantidad</label>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setQty(Math.max(1, qty - 1))}
                className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                value={qty}
                onChange={(e) => setQty(Math.max(1, parseInt(e.target.value) || 1))}
                className="flex-1 text-center text-lg font-bold px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-700 outline-none focus:ring-2 focus:ring-brand-200"
              />
              <button
                onClick={() => setQty(qty + 1)}
                className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 hover:bg-slate-200 transition-colors"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-slate-50 border border-slate-200">
            <span className="text-sm text-slate-500">Nuevo stock resultante:</span>
            <span className={`text-xl font-bold ${type === 'in' ? 'text-emerald-600' : 'text-red-600'}`}>{newStock}</span>
          </div>
        </div>

        <div className="px-6 py-4 border-t border-slate-200 flex gap-3">
          <button onClick={onClose} className="flex-1 py-3 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200 transition-colors">
            Cancelar
          </button>
          <button
            onClick={onConfirm}
            className={`flex-1 py-3 rounded-xl text-white font-bold shadow-lg transition-all active:scale-[0.98] ${
              type === 'in'
                ? 'bg-gradient-to-r from-emerald-500 to-emerald-600 shadow-emerald-200 hover:from-emerald-600 hover:to-emerald-700'
                : 'bg-gradient-to-r from-red-500 to-red-600 shadow-red-200 hover:from-red-600 hover:to-red-700'
            }`}
          >
            Confirmar ajuste
          </button>
        </div>
      </div>
    </div>
  );
}
