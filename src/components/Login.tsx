import { useState, useEffect, useRef } from 'react';
import { Lock, LogIn, Eye, EyeOff, AlertCircle, CheckCircle2, Store } from 'lucide-react';
import donaImg from '../imgs/Dona.png';
import type { User as AppUser } from '@/types';

interface LoginProps {
  users: AppUser[];
  onLogin: (user: AppUser) => void;
}

export function Login({ users, onLogin }: LoginProps) {
  const availableUsers = users.length > 0 ? users : [
    {
      id: 'u_admin',
      name: 'Administrador',
      username: 'admin',
      password: 'admin123',
      role: 'Administrador' as const,
      branch: 'Sucursal Cochabamba - Tiquipaya',
      cashRegister: 'Caja Única',
      active: true,
      lastLogin: '',
      avatarColor: 'from-brand-400 to-rose-300',
    },
  ];

  const [selectedUser, setSelectedUser] = useState<AppUser>(availableUsers[0]);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const passwordInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (availableUsers.length > 0) {
      const currentExists = availableUsers.find((u) => u.id === selectedUser?.id);
      if (!currentExists) {
        setSelectedUser(availableUsers[0]);
      }
    }
  }, [availableUsers]);

  useEffect(() => {
    setError('');
    setPassword('');
    passwordInputRef.current?.focus();
  }, [selectedUser?.id]);

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');

    if (!selectedUser) {
      setError('Por favor selecciona un usuario.');
      return;
    }

    if (!selectedUser.active) {
      setError(`La cuenta de ${selectedUser.name} está desactivada. Consulta con un administrador.`);
      return;
    }

    if (selectedUser.password !== password) {
      setError('Contraseña incorrecta. Por favor intenta de nuevo.');
      return;
    }

    onLogin(selectedUser);
  };

  return (
    <div className="min-h-screen w-screen bg-[#faf7f5] flex flex-col justify-between items-center p-6 text-slate-800 font-sans select-none">
      <div className="w-full max-w-md pt-4 flex items-center justify-between text-xs text-slate-400">
        <span className="flex items-center gap-1 font-semibold text-brand-600">
          <Store className="w-3.5 h-3.5" />
          Dulzzi Cochabamba - Tiquipaya
        </span>
        <span>Caja Única</span>
      </div>

      <div className="w-full max-w-md my-auto">
        <div className="bg-white rounded-3xl shadow-xl shadow-rose-950/5 border border-rose-100 p-8">
          {/* Logo y Encabezado */}
          <div className="flex flex-col items-center text-center mb-6">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-tr from-brand-400 to-brand-300 flex items-center justify-center p-2.5 shadow-md shadow-brand-500/20 mb-3 border border-rose-100">
              <img src={donaImg} alt="Dulzzi" className="w-full h-full object-contain filter drop-shadow" />
            </div>
            <h1 className="text-2xl font-black tracking-tight text-slate-800">
              Dulzzi Candy Store
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Acceso al Sistema POS de Caja
            </p>
          </div>

          {/* Selector de Usuarios */}
          <div className="mb-5">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              ¿Quién eres? Selecciona tu usuario:
            </label>
            <div className="grid grid-cols-1 gap-2 max-h-48 overflow-y-auto pr-1">
              {availableUsers.map((user) => {
                const isSelected = selectedUser?.id === user.id;
                return (
                  <button
                    key={user.id}
                    type="button"
                    onClick={() => setSelectedUser(user)}
                    className={`w-full flex items-center justify-between p-3 rounded-2xl text-left border transition-all ${
                      isSelected
                        ? 'bg-rose-50/70 border-brand-300 ring-2 ring-brand-200/50 shadow-sm'
                        : 'bg-white hover:bg-rose-50/30 border-slate-200/70 text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${user.avatarColor || 'from-brand-400 to-rose-300'} flex items-center justify-center font-bold text-white shadow-sm text-sm`}
                      >
                        {user.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <p className={`text-sm font-bold ${isSelected ? 'text-brand-900' : 'text-slate-700'}`}>
                          {user.name}
                        </p>
                        <p className="text-xs text-slate-400 font-mono">@{user.username}</p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                          user.role === 'Administrador'
                            ? 'bg-purple-50 text-purple-700 border-purple-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}
                      >
                        {user.role === 'Cajero' ? 'Vendedor' : user.role}
                      </span>
                      {isSelected && (
                        <span className="text-[10px] text-brand-600 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-brand-500" /> Listo
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Formulario de Contraseña */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Contraseña para <span className="text-brand-600">@{selectedUser?.username}</span>:
                </label>
              </div>

              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock className="w-4 h-4" />
                </div>
                <input
                  ref={passwordInputRef}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (error) setError('');
                  }}
                  placeholder="Ingresa tu clave de acceso..."
                  className="w-full pl-10 pr-10 py-3 rounded-2xl bg-rose-50/20 border border-slate-200 text-slate-800 placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-brand-200 focus:border-brand-400 transition-all font-medium"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 animate-shake">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!password}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-brand-400 to-brand-500 text-white font-bold text-sm shadow-md shadow-brand-500/20 hover:from-brand-500 hover:to-brand-600 active:scale-[0.98] transition-all flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <LogIn className="w-4 h-4" />
              Ingresar a Caja
            </button>
          </form>
        </div>
      </div>

      <div className="text-center text-xs text-slate-400 pb-2">
        Dulzzi POS v0.1.0 · Sucursal Cochabamba - Tiquipaya
      </div>
    </div>
  );
}
