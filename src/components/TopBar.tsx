import { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bell,
  Search,
  LogOut,
  AlertTriangle,
  Lock,
  LockOpen,
  CheckCircle2,
  X,
  Package,
  ChevronRight,
} from 'lucide-react';
import type { CashShift, User, Product, View } from '@/types';

interface TopBarProps {
  title: string;
  subtitle: string;
  currentUser: User;
  shift: CashShift | null;
  products?: Product[];
  onNavigate?: (view: View) => void;
  onLogout: () => void;
}

export function TopBar({
  title,
  subtitle,
  currentUser,
  shift,
  products = [],
  onNavigate,
  onLogout,
}: TopBarProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const popoverRef = useRef<HTMLDivElement>(null);

  const cashOpen = shift?.status === 'Abierta';

  // Generar notificaciones en tiempo real
  const notifications = useMemo(() => {
    const list: {
      id: string;
      title: string;
      message: string;
      type: 'warning' | 'alert' | 'info';
      time: string;
      actionView?: View;
    }[] = [];

    // Alerta de caja
    if (!cashOpen) {
      list.push({
        id: 'cash-closed',
        title: 'Caja cerrada',
        message: 'No hay turno activo. Abre la caja en Arqueo para poder cobrar en el POS.',
        type: 'warning',
        time: 'Ahora',
        actionView: 'cash',
      });
    } else {
      list.push({
        id: `cash-open-${shift.id}`,
        title: 'Caja abierta y operando',
        message: `${shift.cashRegister} abierta por ${shift.cashier} con fondo inicial.`,
        type: 'info',
        time: shift.openingTime,
        actionView: 'cash',
      });
    }

    // Alertas de stock
    const outOfStock = products.filter((p) => p.stock <= 0);
    const lowStock = products.filter((p) => p.stock > 0 && p.stock < p.minStock);

    if (outOfStock.length > 0) {
      list.push({
        id: 'out-of-stock-alert',
        title: `${outOfStock.length} producto(s) agotados`,
        message: outOfStock.map((p) => p.name).slice(0, 3).join(', ') + (outOfStock.length > 3 ? '...' : ''),
        type: 'alert',
        time: 'Inventario',
        actionView: 'inventory',
      });
    }

    if (lowStock.length > 0) {
      list.push({
        id: 'low-stock-alert',
        title: `${lowStock.length} producto(s) con bajo stock`,
        message: lowStock.map((p) => `${p.name} (${p.stock}u)`).slice(0, 3).join(', ') + (lowStock.length > 3 ? '...' : ''),
        type: 'warning',
        time: 'Inventario',
        actionView: 'inventory',
      });
    }

    return list;
  }, [cashOpen, shift, products]);

  const unreadCount = notifications.filter((n) => !readIds.has(n.id)).length;

  const markAllRead = () => {
    setReadIds(new Set(notifications.map((n) => n.id)));
  };

  // Cerrar popover al hacer clic fuera
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setShowNotifications(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header className="h-16 shrink-0 bg-white/90 backdrop-blur-md border-b border-rose-100/70 flex items-center justify-between px-6 z-20">
      <div>
        <h1 className="text-lg font-bold text-slate-800 leading-tight">{title}</h1>
        <p className="text-xs text-slate-400">{subtitle}</p>
      </div>

      <div className="flex items-center gap-3">
        {/* Cash status pill */}
        <button
          onClick={() => onNavigate && onNavigate('cash')}
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all shadow-sm ${
            cashOpen
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80 hover:bg-emerald-100'
              : 'bg-rose-50 text-rose-700 border border-rose-200/80 hover:bg-rose-100'
          }`}
          title={cashOpen ? 'Ver arqueo del turno activo' : 'Hacer clic para abrir caja'}
        >
          {cashOpen ? (
            <>
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse-soft" />
              <span>{shift?.cashRegister} abierta</span>
            </>
          ) : (
            <>
              <Lock className="w-3.5 h-3.5 text-rose-500" />
              <span>Caja cerrada · Abrir</span>
            </>
          )}
        </button>

        {/* Notifications Button & Dropdown */}
        <div className="relative" ref={popoverRef}>
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="relative w-10 h-10 rounded-2xl bg-rose-50/70 hover:bg-rose-100 text-slate-600 hover:text-brand-600 flex items-center justify-center transition-all shadow-sm"
            title="Centro de notificaciones"
          >
            <Bell className="w-5 h-5 text-slate-600" />
            {unreadCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-brand-500 text-white text-[10px] font-bold flex items-center justify-center shadow-md animate-scale-in">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Notifications Popover */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 sm:w-96 rounded-3xl bg-white shadow-2xl border border-rose-100/80 p-4 z-50 animate-scale-in">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Bell className="w-4 h-4 text-brand-500" />
                  <h4 className="text-sm font-bold text-slate-800">Notificaciones</h4>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-rose-100 text-brand-700 font-semibold">
                    {unreadCount} nuevas
                  </span>
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={markAllRead}
                    className="text-xs text-brand-600 hover:underline font-semibold"
                  >
                    Marcar leídas
                  </button>
                )}
              </div>

              <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto my-2">
                {notifications.map((n) => {
                  const isRead = readIds.has(n.id);
                  return (
                    <div
                      key={n.id}
                      onClick={() => {
                        setReadIds((prev) => new Set([...prev, n.id]));
                        if (n.actionView && onNavigate) {
                          onNavigate(n.actionView);
                          setShowNotifications(false);
                        }
                      }}
                      className={`p-3 rounded-2xl transition-all cursor-pointer hover:bg-rose-50/40 flex items-start gap-3 my-1 ${
                        isRead ? 'opacity-60' : 'bg-rose-50/20'
                      }`}
                    >
                      <div
                        className={`w-8 h-8 rounded-xl shrink-0 flex items-center justify-center mt-0.5 ${
                          n.type === 'alert'
                            ? 'bg-rose-100 text-rose-600'
                            : n.type === 'warning'
                            ? 'bg-amber-100 text-amber-600'
                            : 'bg-emerald-100 text-emerald-600'
                        }`}
                      >
                        {n.type === 'alert' ? (
                          <AlertTriangle className="w-4 h-4" />
                        ) : n.type === 'warning' ? (
                          <Lock className="w-4 h-4" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <p className="text-xs font-bold text-slate-800 truncate">{n.title}</p>
                          <span className="text-[10px] text-slate-400">{n.time}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 leading-snug line-clamp-2">{n.message}</p>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-300 shrink-0 self-center" />
                    </div>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 text-center">
                <span className="text-[11px] text-slate-400">Sucursal Cochabamba - Tiquipaya</span>
              </div>
            </div>
          )}
        </div>

        {/* Divider */}
        <div className="w-px h-7 bg-rose-100" />

        {/* User Badge */}
        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-sm font-bold text-slate-800 leading-tight">{currentUser.name}</p>
            <p className="text-[11px] text-brand-600 font-semibold">{currentUser.role} · Caja única</p>
          </div>
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-brand-400 to-rose-300 flex items-center justify-center shadow-sm text-white font-bold text-sm">
            {currentUser.name.charAt(0)}
          </div>
          <button
            onClick={onLogout}
            title="Cerrar sesión"
            className="w-9 h-9 rounded-2xl bg-rose-50/70 hover:bg-rose-100 text-slate-500 hover:text-rose-600 flex items-center justify-center transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
