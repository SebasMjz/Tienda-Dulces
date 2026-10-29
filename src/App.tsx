import { useState, useEffect } from 'react';
import { Sidebar } from '@/components/Sidebar';
import { TopBar } from '@/components/TopBar';
import { POSTerminal } from '@/components/POSTerminal';
import { Inventory } from '@/components/Inventory';
import { SalesHistory } from '@/components/SalesHistory';
import { Reports } from '@/components/Reports';
import { Settings } from '@/components/Settings';
import { Login } from '@/components/Login';
import { CashRegister } from '@/components/CashRegister';
import { Users } from '@/components/Users';
import type { View, Product, Transaction, User, CashShift, EnabledPayments, CartItem } from '@/types';
import { ALL_PAYMENTS_ON } from '@/types';
import { productService } from '@/services/productService';
import { salesService } from '@/services/salesService';
import { userService } from '@/services/userService';
import { shiftService } from '@/services/shiftService';
import { settingsService } from '@/services/settingsService';
import { printInterceptorService } from '@/services/printInterceptorService';
import { Loader2 } from 'lucide-react';
import donaImg from './imgs/Dona.png';

const VIEW_META: Record<View, { title: string; subtitle: string }> = {
  pos: { title: 'Terminal de venta', subtitle: 'Precios finales en Bs · Cochabamba - Tiquipaya' },
  inventory: { title: 'Inventario', subtitle: 'Control de stock y productos (Bs)' },
  sales: { title: 'Historial de ventas', subtitle: 'Transacciones del turno actual en Bs' },
  cash: { title: 'Arqueo de caja', subtitle: 'Apertura, movimientos y cierre en bolivianos' },
  reports: { title: 'Reportes y métricas', subtitle: 'Resumen del turno y ventas en Bs' },
  users: { title: 'Gestión de usuarios', subtitle: 'Roles, sucursales y accesos a caja' },
  settings: { title: 'Configuración de caja', subtitle: 'Parámetros del sistema POS · BOB (Bs)' },
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [view, setView] = useState<View>('pos');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [shift, setShift] = useState<CashShift | null>(null);
  const [closedShifts, setClosedShifts] = useState<CashShift[]>([]);
  const [storeQrImage, setStoreQrImage] = useState<string | null>(null);
  const [enabledPayments, setEnabledPayments] = useState<EnabledPayments>(ALL_PAYMENTS_ON);
  const [categories, setCategories] = useState<string[]>([]);

  // Carga inicial desde SQLite
  useEffect(() => {
    async function initData() {
      try {
        const [
          loadedProducts,
          loadedTransactions,
          loadedUsers,
          loadedShift,
          loadedClosedShifts,
          loadedPayments,
          loadedQr,
          loadedCategories,
        ] = await Promise.allSettled([
          productService.getAll(),
          salesService.getAll(),
          userService.getAll(),
          shiftService.getCurrentShift(),
          shiftService.getClosedShifts(),
          settingsService.getPaymentsConfig(),
          settingsService.getQrImage(),
          productService.getCategories(),
        ]);

        if (loadedProducts.status === 'fulfilled') setProducts(loadedProducts.value);
        if (loadedTransactions.status === 'fulfilled') setTransactions(loadedTransactions.value);
        if (loadedUsers.status === 'fulfilled' && loadedUsers.value.length > 0) {
          setUsers(loadedUsers.value);
        } else {
          const fallbackUsers = await userService.getAll();
          setUsers(fallbackUsers);
        }
        if (loadedShift.status === 'fulfilled') setShift(loadedShift.value);
        if (loadedClosedShifts.status === 'fulfilled') setClosedShifts(loadedClosedShifts.value);
        if (loadedPayments.status === 'fulfilled') setEnabledPayments(loadedPayments.value);
        if (loadedQr.status === 'fulfilled') setStoreQrImage(loadedQr.value);
        if (loadedCategories.status === 'fulfilled') setCategories(loadedCategories.value);
      } catch (err) {
        console.error('Error cargando datos de SQLite:', err);
        const fallbackUsers = await userService.getAll();
        setUsers(fallbackUsers);
      } finally {
        setLoading(false);
      }
    }

    initData();

    let unlistenPrints: (() => void) | undefined;
    printInterceptorService
      .initListener((res) => {
        if (res.mode === 'direct' && res.transaction) {
          setTransactions((prev) => [res.transaction!, ...prev]);
          shiftService.getCurrentShift().then((cur) => {
            if (cur) setShift(cur);
          });
        }
      })
      .then((unlisten) => {
        unlistenPrints = unlisten;
      });

    return () => {
      if (unlistenPrints) unlistenPrints();
    };
  }, []);

  const handleUpdateProducts: React.Dispatch<React.SetStateAction<Product[]>> = (action) => {
    setProducts((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      if (next.length > prev.length) {
        const added = next.find((p) => !prev.some((old) => old.id === p.id));
        if (added) productService.save(added);
      } else if (next.length === prev.length) {
        for (const p of next) {
          const old = prev.find((o) => o.id === p.id);
          if (old && JSON.stringify(old) !== JSON.stringify(p)) {
            productService.save(p);
          }
        }
      }
      return next;
    });
  };

  const handleUpdateUsers: React.Dispatch<React.SetStateAction<User[]>> = (action) => {
    setUsers((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      if (next.length > prev.length) {
        const added = next.find((u) => !prev.some((old) => old.id === u.id));
        if (added) userService.save(added);
      } else if (next.length === prev.length) {
        for (const u of next) {
          const old = prev.find((o) => o.id === u.id);
          if (old && JSON.stringify(old) !== JSON.stringify(u)) {
            userService.save(u);
          }
        }
      } else if (next.length < prev.length) {
        const deleted = prev.find((u) => !next.some((n) => n.id === u.id));
        if (deleted) userService.delete(deleted.id);
      }
      return next;
    });
  };

  const handleUpdateShift: React.Dispatch<React.SetStateAction<CashShift | null>> = (action) => {
    setShift((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      if (next && (!prev || prev.id !== next.id)) {
        shiftService.openShift(next);
      } else if (next && prev && next.movements.length > prev.movements.length) {
        const newMovement = next.movements[next.movements.length - 1];
        shiftService.addMovement(next.id, newMovement);
      }
      return next;
    });
  };

  const handleUpdateHistory: React.Dispatch<React.SetStateAction<CashShift[]>> = (action) => {
    setClosedShifts((prev) => {
      const next = typeof action === 'function' ? action(prev) : action;
      if (next.length > prev.length) {
        shiftService.closeShift(next[0]);
      }
      return next;
    });
  };

  const handleTogglePayment = (key: keyof EnabledPayments) => {
    setEnabledPayments((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      if (!next.cash && !next.card && !next.qr) return prev;
      settingsService.savePaymentsConfig(next);
      return next;
    });
  };

  const handleQrChange = (img: string | null) => {
    setStoreQrImage(img);
    settingsService.saveQrImage(img);
  };

  const handleAddCategory = async (catName: string) => {
    await productService.addCategory(catName);
    const updated = await productService.getCategories();
    setCategories(updated);
  };

  const handleCancelSale = async (transactionId: string, reason: string) => {
    if (!currentUser) return;
    await salesService.cancelTransaction(transactionId, reason, currentUser.name, shift?.id);
    const [updatedTxs, updatedProds, updatedShift, updatedClosed] = await Promise.all([
      salesService.getAll(),
      productService.getAll(),
      shiftService.getCurrentShift(),
      shiftService.getClosedShifts(),
    ]);
    setTransactions(updatedTxs);
    setProducts(updatedProds);
    if (updatedShift) setShift(updatedShift);
    setClosedShifts(updatedClosed);
  };

  const handleUpdateSale = async (
    transactionId: string,
    updates: { paymentMethod: Transaction['paymentMethod']; paymentReference?: string },
    reason: string
  ) => {
    if (!currentUser) return;
    await salesService.updateTransaction(transactionId, updates, reason, currentUser.name, shift?.id);
    const [updatedTxs, updatedShift, updatedClosed] = await Promise.all([
      salesService.getAll(),
      shiftService.getCurrentShift(),
      shiftService.getClosedShifts(),
    ]);
    setTransactions(updatedTxs);
    if (updatedShift) setShift(updatedShift);
    setClosedShifts(updatedClosed);
  };

  const handleReopenShift = async (shiftId: string, reason: string) => {
    if (!currentUser) return;
    const reopened = await shiftService.reopenShift(shiftId, reason, currentUser.name);
    const [updatedClosed, current] = await Promise.all([
      shiftService.getClosedShifts(),
      shiftService.getCurrentShift(),
    ]);
    setClosedShifts(updatedClosed);
    setShift(current || reopened);
  };

  const handleCheckout = async (transaction: Transaction, cart: CartItem[]) => {
    await salesService.processCheckout(transaction, cart, shift?.id);
    setTransactions((prev) => [transaction, ...prev]);
    // Actualizar stock localmente
    setProducts((prev) =>
      prev.map((p) => {
        const item = cart.find((i) => i.product.id === p.id);
        return item ? { ...p, stock: Math.max(0, p.stock - item.quantity) } : p;
      })
    );

    // Reflejar venta en turno de caja
    if (shift) {
      const ref = transaction.paymentReference ? ` · Ref: ${transaction.paymentReference}` : '';
      const desc =
        transaction.paymentMethod === 'Efectivo'
          ? `Ticket ${transaction.ticketNumber} · Efectivo`
          : `Ticket ${transaction.ticketNumber} · ${transaction.paymentMethod}${ref}`;

      const newMovement = {
        id: `m${Date.now()}`,
        time: transaction.time,
        type: 'Venta' as const,
        description: desc,
        paymentMethod: transaction.paymentMethod,
        amount: transaction.total,
        user: transaction.cashier,
      };

      setShift((prev) =>
        prev
          ? {
              ...prev,
              movements: [...prev.movements, newMovement],
            }
          : prev
      );
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center h-screen w-screen bg-slate-900 text-white font-sans">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-brand-500 to-accent-500 flex items-center justify-center shadow-lg shadow-brand-500/20 p-1 overflow-hidden">
            <img src={donaImg} alt="Dulzzi" className="w-full h-full object-contain filter drop-shadow" />
          </div>
          <span className="text-2xl font-bold tracking-tight">Dulzzi</span>
        </div>
        <div className="flex items-center gap-2 text-slate-400 text-sm">
          <Loader2 className="w-4 h-4 animate-spin text-brand-400" />
          <span>Iniciando base de datos SQLite y servicios nativos...</span>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <Login
        users={users}
        onLogin={(u) => {
          setCurrentUser(u);
          setView('pos');
          userService.updateLastLogin(u.id, new Date().toLocaleString('es-BO'));
        }}
      />
    );
  }

  const navigate = (v: View) => {
    if (currentUser.role !== 'Administrador' && (v === 'reports' || v === 'settings' || v === 'inventory' || v === 'users')) return;
    setView(v);
  };

  const meta = VIEW_META[view];

  return (
    <div className="flex h-screen w-screen bg-slate-100 overflow-hidden font-sans text-slate-900">
      <Sidebar
        current={view}
        onNavigate={navigate}
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        role={currentUser.role}
      />

      <div className="flex-1 flex flex-col overflow-hidden">
        <TopBar
          title={meta.title}
          subtitle={`${meta.subtitle} · Sucursal Cochabamba - Tiquipaya`}
          currentUser={currentUser}
          shift={shift}
          products={products}
          onNavigate={navigate}
          onLogout={() => {
            setCurrentUser(null);
            setView('pos');
          }}
        />

        <main className="flex-1 overflow-hidden">
          {view === 'pos' && (
            <POSTerminal
              products={products}
              onCheckout={handleCheckout}
              cashierName={currentUser.name}
              currentUser={currentUser}
              storeQrImage={storeQrImage}
              enabledPayments={enabledPayments}
              shift={shift}
              onNavigateToCash={() => setView('cash')}
              categories={categories}
            />
          )}
          {view === 'inventory' && (
            <Inventory
              products={products}
              setProducts={handleUpdateProducts}
              currentUser={currentUser}
              categories={categories}
              onAddCategory={handleAddCategory}
            />
          )}
          {view === 'sales' && (
            <SalesHistory
              transactions={transactions}
              onCancelSale={handleCancelSale}
              currentUser={currentUser}
              shift={shift}
            />
          )}
          {view === 'cash' && (
            <CashRegister
              shift={shift}
              setShift={handleUpdateShift}
              history={closedShifts}
              setHistory={handleUpdateHistory}
              currentUser={currentUser}
              enabledPayments={enabledPayments}
              transactions={transactions}
              products={products}
              onProductWithdrawal={async (productId, qty) => {
                await productService.updateStock(productId, qty);
                const updated = await productService.getAll();
                setProducts(updated);
              }}
              onCancelSale={handleCancelSale}
              onUpdateSale={handleUpdateSale}
              onReopenShift={handleReopenShift}
            />
          )}
          {view === 'reports' && (
            <Reports
              products={products}
              transactions={transactions}
              shifts={closedShifts}
              currentShift={shift}
              currentUser={currentUser}
            />
          )}
          {view === 'users' && <Users users={users} setUsers={handleUpdateUsers} currentUser={currentUser} />}
          {view === 'settings' && (
            <Settings
              qrImage={storeQrImage}
              onQrChange={handleQrChange}
              enabledPayments={enabledPayments}
              onTogglePayment={handleTogglePayment}
            />
          )}
        </main>
      </div>
    </div>
  );
}
