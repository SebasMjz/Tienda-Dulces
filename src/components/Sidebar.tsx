import {
  ShoppingCart,
  Package,
  Receipt,
  BarChart3,
  Settings,
  ChevronLeft,
  ChevronRight,
  Vault,
  Users,
  ArrowLeftRight,
} from 'lucide-react';
import donaImg from '../imgs/Dona.png';
import type { View, Role } from '@/types';

interface SidebarProps {
  current: View;
  onNavigate: (view: View) => void;
  collapsed: boolean;
  onToggle: () => void;
  role: Role;
}

const NAV_ITEMS: { id: View; label: string; icon: typeof ShoppingCart; roles: Role[] }[] = [
  { id: 'pos', label: 'Caja (POS)', icon: ShoppingCart, roles: ['Administrador', 'Vendedor', 'Cajero'] },
  { id: 'inventory', label: 'Inventario', icon: Package, roles: ['Administrador'] },
  { id: 'sales', label: 'Ventas', icon: Receipt, roles: ['Administrador', 'Vendedor', 'Cajero'] },
  { id: 'cash', label: 'Arqueo de caja', icon: Vault, roles: ['Administrador', 'Vendedor', 'Cajero'] },
  { id: 'movements', label: 'Movimientos', icon: ArrowLeftRight, roles: ['Administrador', 'Vendedor', 'Cajero'] },
  { id: 'reports', label: 'Reportes', icon: BarChart3, roles: ['Administrador'] },
  { id: 'users', label: 'Usuarios', icon: Users, roles: ['Administrador'] },
  { id: 'settings', label: 'Configuración', icon: Settings, roles: ['Administrador'] },
];

export function Sidebar({ current, onNavigate, collapsed, onToggle, role }: SidebarProps) {
  const visibleItems = NAV_ITEMS.filter((item) => item.roles.includes(role));
  return (
    <aside
      className={`${collapsed ? 'w-20' : 'w-60'} shrink-0 bg-[#1e1e2d] border-r border-slate-700/50 flex flex-col transition-all duration-300 ease-in-out`}
    >
      {/* Logo */}
      <div className="h-16 flex items-center gap-3 px-5 border-b border-slate-800 shrink-0">
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-brand-400 to-brand-300 flex items-center justify-center shrink-0 shadow-md shadow-brand-500/20 p-1 overflow-hidden">
          <img src={donaImg} alt="Dulzzi" className="w-full h-full object-contain filter drop-shadow" />
        </div>
        {!collapsed && (
          <div className="animate-fade-in overflow-hidden">
            <p className="text-white font-bold text-sm leading-tight tracking-wide">Dulzzi</p>
            <p className="text-rose-200/60 text-xs">Dulcería · Bs</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 py-4 px-3 space-y-1.5 overflow-y-auto">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = current === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl transition-all duration-200 group relative ${
                active
                  ? 'bg-brand-500/25 text-white font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {active && (
                <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1.5 h-6 rounded-r-full bg-brand-400 shadow-sm" />
              )}
              <Icon
                className={`w-5 h-5 shrink-0 transition-transform group-hover:scale-105 ${
                  active ? 'text-brand-300' : 'text-slate-400'
                }`}
              />
              {!collapsed && (
                <span className="text-sm font-medium animate-fade-in">{item.label}</span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Collapse toggle */}
      <div className="p-3 border-t border-slate-800 shrink-0">
        <button
          onClick={onToggle}
          className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 transition-colors text-xs font-semibold"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          {!collapsed && <span>Contraer</span>}
        </button>
      </div>
    </aside>
  );
}
