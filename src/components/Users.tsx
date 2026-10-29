import { useMemo, useState } from 'react';
import {
  Search, Plus, X, Users as UsersIcon, ShieldCheck, UserCog,
  CircleUserRound, ToggleLeft, ToggleRight, Pencil, Trash2, KeyRound,
  Store,
} from 'lucide-react';
import type { Role, User } from '@/types';

interface UsersProps {
  users: User[];
  setUsers: React.Dispatch<React.SetStateAction<User[]>>;
  currentUser: User;
}

const STORE_BRANCH = 'Sucursal Cochabamba - Tiquipaya';
const STORE_REGISTER = 'Caja Única';

const ROLE_BADGE: Record<string, string> = {
  Administrador: 'bg-purple-100 text-purple-800 border-purple-200',
  Vendedor: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Cajero: 'bg-emerald-100 text-emerald-800 border-emerald-200',
};

const ROLE_DESC: Record<string, string> = {
  Administrador: 'Acceso total: ventas, inventario, reportes, arqueos, control absoluto de impresoras y usuarios.',
  Vendedor: 'Opera el punto de venta (POS), cobra productos e impresiones, y realiza el arqueo de su turno.',
  Cajero: 'Opera el punto de venta (POS), cobra productos e impresiones, y realiza el arqueo de su turno.',
};

export function Users({ users, setUsers, currentUser }: UsersProps) {
  const [search, setSearch] = useState('');
  const [filterRole, setFilterRole] = useState('Todos');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<User | null>(null);

  const isAdmin = currentUser.role === 'Administrador';

  const filtered = useMemo(() => {
    return users.filter((u) => {
      const matchesSearch =
        u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.username.toLowerCase().includes(search.toLowerCase());
      const userRoleDisplay = u.role === 'Cajero' ? 'Vendedor' : u.role;
      const matchesRole = filterRole === 'Todos' || userRoleDisplay === filterRole;
      return matchesSearch && matchesRole;
    });
  }, [users, search, filterRole]);

  const stats = useMemo(() => ({
    total: users.length,
    active: users.filter((u) => u.active).length,
    admins: users.filter((u) => u.role === 'Administrador').length,
    sellers: users.filter((u) => u.role === 'Vendedor' || u.role === 'Cajero').length,
  }), [users]);

  const toggleActive = (id: string) => {
    if (!isAdmin) return;
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, active: !u.active } : u)));
  };

  const handleDelete = () => {
    if (!confirmDelete) return;
    setUsers((prev) => prev.filter((u) => u.id !== confirmDelete.id));
    setConfirmDelete(null);
  };

  const handleSave = (user: User) => {
    if (editing) {
      setUsers((prev) => prev.map((u) => (u.id === user.id ? user : u)));
    } else {
      setUsers((prev) => [user, ...prev]);
    }
    setModalOpen(false);
    setEditing(null);
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-6">
      {/* Branch & PC Banner */}
      <div className="bg-gradient-to-r from-rose-50 to-pink-50/60 rounded-3xl border border-rose-100 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-white shadow-sm flex items-center justify-center text-brand-500">
            <Store className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-800">{STORE_BRANCH}</h3>
            <p className="text-xs text-slate-500">Terminal de Caja Única · Acceso local para el personal de la tienda</p>
          </div>
        </div>
        <span className="self-start sm:self-center px-3 py-1.5 rounded-full bg-white text-brand-700 text-xs font-bold border border-rose-200/60 shadow-sm">
          PC Local · Dulzzi
        </span>
      </div>

      {!isAdmin && (
        <div className="flex items-center gap-3 px-5 py-4 rounded-2xl bg-amber-50 border border-amber-200/70 text-amber-800">
          <ShieldCheck className="w-5 h-5 shrink-0" />
          <p className="text-sm">
            Estás viendo como <b>{currentUser.role}</b>. Solo un <b>Administrador</b> puede añadir o modificar usuarios.
          </p>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <MiniStat icon={UsersIcon} label="Total usuarios" value={String(stats.total)} color="bg-rose-50 text-brand-600" />
        <MiniStat icon={CircleUserRound} label="Activos" value={String(stats.active)} color="bg-emerald-50 text-emerald-600" />
        <MiniStat icon={ShieldCheck} label="Administradores" value={String(stats.admins)} color="bg-purple-50 text-purple-600" />
        <MiniStat icon={UserCog} label="Vendedores" value={String(stats.sellers)} color="bg-emerald-50 text-emerald-700" />
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="flex-1 flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-white border border-rose-100 focus-within:ring-2 focus-within:ring-rose-200 shadow-sm">
          <Search className="w-4 h-4 text-slate-400" />
          <input
            type="text"
            placeholder="Buscar por nombre o usuario..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 bg-transparent text-sm text-slate-700 outline-none"
          />
        </div>

        <select
          value={filterRole}
          onChange={(e) => setFilterRole(e.target.value)}
          className="px-4 py-2.5 rounded-2xl bg-white border border-rose-100 text-sm text-slate-700 outline-none cursor-pointer shadow-sm font-semibold"
        >
          <option value="Todos">Todos los roles</option>
          <option value="Administrador">Administrador</option>
          <option value="Vendedor">Vendedor</option>
        </select>

        {isAdmin && (
          <button
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="px-5 py-2.5 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-500 text-white font-semibold text-sm shadow-md shadow-brand-500/20 hover:from-brand-500 hover:to-brand-600 transition-all flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            Añadir usuario
          </button>
        )}
      </div>

      {/* Users Table */}
      <div className="bg-white rounded-3xl border border-rose-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-rose-50/40 border-b border-rose-100 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="px-5 py-3.5">Usuario</th>
                <th className="px-5 py-3.5">Rol</th>
                <th className="px-5 py-3.5">Estado</th>
                <th className="px-5 py-3.5">Último acceso</th>
                {isAdmin && <th className="px-5 py-3.5 text-center">Acciones</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-50">
              {filtered.map((u) => {
                const isSelf = u.id === currentUser.id;
                return (
                  <tr key={u.id} className="hover:bg-rose-50/20 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <div className={`w-10 h-10 rounded-2xl bg-gradient-to-tr ${u.avatarColor} flex items-center justify-center text-white font-bold text-sm shadow-sm`}>
                          {u.name.charAt(0)}
                        </div>
                        <div>
                          <p className="font-bold text-slate-800 flex items-center gap-2">
                            {u.name}
                            {isSelf && (
                              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-brand-700">
                                Tú
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-slate-400 font-mono">@{u.username}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`text-xs font-bold px-3 py-1 rounded-full border ${ROLE_BADGE[u.role] || ROLE_BADGE['Vendedor']}`}>
                        {u.role === 'Cajero' ? 'Vendedor' : u.role}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <button
                        onClick={() => toggleActive(u.id)}
                        disabled={!isAdmin || isSelf}
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full border transition-all ${
                          u.active
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        } ${!isAdmin || isSelf ? 'cursor-default' : 'cursor-pointer hover:opacity-80'}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${u.active ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                        {u.active ? 'Activo' : 'Inactivo'}
                      </button>
                    </td>
                    <td className="px-5 py-4 text-xs text-slate-500">
                      {u.lastLogin || 'Nunca ha iniciado sesión'}
                    </td>
                    {isAdmin && (
                      <td className="px-5 py-4 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            onClick={() => {
                              setEditing(u);
                              setModalOpen(true);
                            }}
                            className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 hover:bg-rose-50 hover:text-brand-600 flex items-center justify-center transition-colors"
                            title="Editar usuario"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {!isSelf && (
                            <button
                              onClick={() => setConfirmDelete(u)}
                              className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition-colors"
                              title="Eliminar usuario"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* User Modal (Single Store / Single PC) */}
      {modalOpen && (
        <UserModal
          initial={editing}
          onClose={() => {
            setModalOpen(false);
            setEditing(null);
          }}
          onSave={handleSave}
        />
      )}

      {/* Confirm Delete */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl p-6 max-w-sm w-full animate-scale-in text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-800">¿Eliminar usuario?</h3>
            <p className="text-xs text-slate-500">
              Se eliminará el acceso de <b>{confirmDelete.name}</b> a esta caja.
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setConfirmDelete(null)}
                className="flex-1 py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-sm hover:bg-slate-200"
              >
                Cancelar
              </button>
              <button
                onClick={handleDelete}
                className="flex-1 py-2.5 rounded-2xl bg-red-600 text-white font-bold text-sm shadow hover:bg-red-700"
              >
                Eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MiniStat({ icon: Icon, label, value, color }: { icon: typeof UsersIcon; label: string; value: string; color: string }) {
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

interface UserModalProps {
  initial: User | null;
  onClose: () => void;
  onSave: (user: User) => void;
}

function UserModal({ initial, onClose, onSave }: UserModalProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [username, setUsername] = useState(initial?.username ?? '');
  const [password, setPassword] = useState(initial?.password ?? '');
  const [role, setRole] = useState<Role>(initial?.role === 'Administrador' ? 'Administrador' : 'Vendedor');
  const [active, setActive] = useState(initial?.active ?? true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !username.trim() || (!initial && !password.trim())) return;

    onSave({
      id: initial?.id ?? `u_${Date.now()}`,
      name: name.trim(),
      username: username.trim().toLowerCase(),
      password: password ? password.trim() : (initial?.password ?? '1234'),
      role,
      branch: STORE_BRANCH,
      cashRegister: STORE_REGISTER,
      active,
      lastLogin: initial?.lastLogin ?? 'Nunca',
      avatarColor: initial?.avatarColor ?? 'from-brand-400 to-rose-300',
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4 animate-fade-in">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md animate-scale-in overflow-hidden border border-rose-100">
        <div className="px-6 py-5 border-b border-rose-100 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-800">
            {initial ? 'Editar usuario' : 'Nuevo usuario del sistema'}
          </h3>
          <button onClick={onClose} className="w-8 h-8 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Nombre completo</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ej: Sofía Quispe"
              className="w-full px-4 py-2.5 rounded-2xl bg-rose-50/30 border border-rose-100 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Usuario</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="sofia"
                className="w-full px-4 py-2.5 rounded-2xl bg-rose-50/30 border border-rose-100 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                {initial ? 'Nueva contraseña' : 'Contraseña'}
              </label>
              <input
                type="password"
                required={!initial}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={initial ? 'Dejar en blanco para no cambiar' : '****'}
                className="w-full px-4 py-2.5 rounded-2xl bg-rose-50/30 border border-rose-100 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">Rol en el sistema</label>
            <select
              value={role === 'Cajero' ? 'Vendedor' : role}
              onChange={(e) => setRole(e.target.value as Role)}
              className="w-full px-4 py-2.5 rounded-2xl bg-rose-50/30 border border-rose-100 text-sm text-slate-800 outline-none focus:ring-2 focus:ring-brand-200 cursor-pointer font-semibold"
            >
              <option value="Vendedor">Vendedor</option>
              <option value="Administrador">Administrador</option>
            </select>
            <p className="text-xs text-slate-400 mt-1.5">{ROLE_DESC[role] || ROLE_DESC['Vendedor']}</p>
          </div>

          <div className="flex items-center justify-between p-3 rounded-2xl bg-rose-50/30 border border-rose-100">
            <div>
              <p className="text-xs font-bold text-slate-700">Estado de cuenta</p>
              <p className="text-[11px] text-slate-400">Permitir inicio de sesión en este equipo</p>
            </div>
            <button
              type="button"
              onClick={() => setActive(!active)}
              className={`transition-colors ${active ? 'text-brand-500' : 'text-slate-300'}`}
            >
              {active ? <ToggleRight className="w-8 h-8" /> : <ToggleLeft className="w-8 h-8" />}
            </button>
          </div>

          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-2xl bg-slate-100 text-slate-600 font-semibold text-sm hover:bg-slate-200"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-500 text-white font-bold text-sm shadow hover:from-brand-500 hover:to-brand-600"
            >
              Guardar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
