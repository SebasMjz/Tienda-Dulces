import { useState } from 'react';
import {
  Store,
  Receipt,
  Printer,
  Save,
  ToggleLeft,
  ToggleRight,
  Coins,
  CreditCard,
  QrCode,
  Bell,
  ImagePlus,
  Trash2,
  Database,
  RefreshCw,
  CheckCircle2,
  XCircle,
} from 'lucide-react';

import type { EnabledPayments } from '@/types';
import { printService } from '@/services/printService';
import { checkDbStatus, type DbStatusInfo } from '@/services/db';

import { PrinterInterceptorSettings } from './PrinterInterceptorSettings';

interface SettingsProps {
  qrImage: string | null;
  onQrChange: (img: string | null) => void;
  enabledPayments: EnabledPayments;
  onTogglePayment: (key: keyof EnabledPayments) => void;
}

export function Settings({ qrImage, onQrChange, enabledPayments, onTogglePayment }: SettingsProps) {
  const [activeTab, setActiveTab] = useState<'general' | 'printers' | 'hardware'>('general');
  const [storeName, setStoreName] = useState('Dulzzi Candy Store');
  const [phone, setPhone] = useState('4-4312345 · 789-01234');
  const [address, setAddress] = useState('Av. Ecológica, Tiquipaya · Cochabamba, Bolivia');
  const [rfc, setRfc] = useState('123456789');
  const [currency, setCurrency] = useState('BOB');
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>('80mm');
  const [autoPrint, setAutoPrint] = useState(true);
  const [lowStockAlert, setLowStockAlert] = useState(true);
  const [saved, setSaved] = useState(false);
  const [dbStatus, setDbStatus] = useState<DbStatusInfo | null>(null);
  const [checkingDb, setCheckingDb] = useState(false);

  const handleTestDb = async () => {
    setCheckingDb(true);
    try {
      const res = await checkDbStatus();
      setDbStatus(res);
    } catch (err: any) {
      setDbStatus({
        connected: false,
        isNative: false,
        message: err?.message || 'Error de conexión',
        userCount: 0,
      });
    } finally {
      setCheckingDb(false);
    }
  };

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="h-full overflow-y-auto p-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Navegación por pestañas */}
        <div className="flex items-center gap-2 p-1.5 bg-slate-200/80 rounded-2xl w-fit">
          <button
            type="button"
            onClick={() => setActiveTab('general')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'general'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Store className="w-4 h-4 text-brand-600" />
            General & Pagos
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('printers')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'printers'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Printer className="w-4 h-4" />
            Interceptor de Impresiones
            <span
              className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                activeTab === 'printers' ? 'bg-indigo-500 text-white' : 'bg-indigo-100 text-indigo-700'
              }`}
            >
              Nuevo
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('hardware')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 ${
              activeTab === 'hardware'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Receipt className="w-4 h-4 text-slate-600" />
            Tickets Térmicos & BD
          </button>
        </div>

        {activeTab === 'printers' && <PrinterInterceptorSettings />}

        {activeTab === 'general' && (
          <div className="space-y-6 animate-fade-in">
        {/* Store info */}
        <SettingsSection icon={Store} title="Información de la tienda" subtitle="Datos que aparecen en los tickets impresos">
          <Field label="Nombre de la tienda">
            <input type="text" value={storeName} onChange={(e) => setStoreName(e.target.value)} className={inputClass} />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Teléfono">
              <input type="text" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
            </Field>
            <Field label="NIT">
              <input type="text" value={rfc} onChange={(e) => setRfc(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <Field label="Dirección">
            <input type="text" value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} />
          </Field>
        </SettingsSection>

        {/* Moneda */}
        <SettingsSection icon={Receipt} title="Moneda" subtitle="Precios finales en bolivianos (Bs), sin impuestos">
          <Field label="Moneda">
            <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={`${inputClass} cursor-pointer`}>
              <option value="BOB">BOB - Boliviano (Bs)</option>
              <option value="USD">USD - Dólar ($us) · solo referencia</option>
            </select>
          </Field>
        </SettingsSection>

        {/* Payment methods */}
        <SettingsSection icon={CreditCard} title="Métodos de pago" subtitle="Activar o desactivar opciones de cobro en el POS y el arqueo">
          <ToggleRow icon={Coins} label="Efectivo" description="Aceptar pagos en efectivo con cálculo de cambio" enabled={enabledPayments.cash} onToggle={() => onTogglePayment('cash')} />
          <ToggleRow icon={CreditCard} label="Tarjeta" description="Procesar pagos con tarjeta de crédito/débito" enabled={enabledPayments.card} onToggle={() => onTogglePayment('card')} />
          <ToggleRow icon={QrCode} label="QR / Transferencia" description="Cobros mediante código QR o transferencia" enabled={enabledPayments.qr} onToggle={() => onTogglePayment('qr')} />
          {!enabledPayments.cash && !enabledPayments.card && !enabledPayments.qr && (
            <p className="text-xs text-red-600 font-semibold px-1">Activa al menos un método para poder vender.</p>
          )}
        </SettingsSection>

        {/* QR de cobro */}
        <SettingsSection icon={QrCode} title="QR de cobro" subtitle="Foto del QR que ven los clientes al pagar con QR">
          {qrImage ? (
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <img
                src={qrImage}
                alt="QR de cobro de la tienda"
                className="w-40 h-40 object-contain rounded-2xl bg-white border border-slate-200 p-2"
              />
              <div className="flex-1 space-y-2 text-center sm:text-left">
                <p className="text-sm text-slate-600">Este QR se muestra en la terminal de venta al cobrar con QR / Transferencia.</p>
                <div className="flex gap-2 justify-center sm:justify-start">
                  <label className="px-4 py-2.5 rounded-xl bg-slate-100 text-slate-600 text-sm font-semibold hover:bg-slate-200 transition-colors cursor-pointer inline-flex items-center gap-2">
                    <ImagePlus className="w-4 h-4" />
                    Cambiar foto
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = () => {
                          if (typeof reader.result === 'string') onQrChange(reader.result);
                        };
                        reader.readAsDataURL(file);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    onClick={() => onQrChange(null)}
                    className="px-4 py-2.5 rounded-xl bg-red-50 text-red-600 text-sm font-semibold hover:bg-red-100 transition-colors inline-flex items-center gap-2"
                  >
                    <Trash2 className="w-4 h-4" />
                    Quitar
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <label className="flex flex-col items-center justify-center gap-2 px-4 py-8 rounded-2xl border-2 border-dashed border-slate-300 text-slate-500 cursor-pointer hover:border-brand-400 hover:text-brand-600 hover:bg-brand-50/50 transition-all">
              <ImagePlus className="w-10 h-10" />
              <span className="text-sm font-semibold">Subir foto del QR</span>
              <span className="text-xs text-slate-400">PNG o JPG · se muestra en el POS al cobrar con QR</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') onQrChange(reader.result);
                  };
                  reader.readAsDataURL(file);
                  e.target.value = '';
                }}
              />
            </label>
          )}
        </SettingsSection>

          {/* Notifications */}
          <SettingsSection icon={Bell} title="Notificaciones" subtitle="Alertas del sistema">
            <ToggleRow icon={Bell} label="Alertas de bajo stock" description="Notificar cuando un producto baja del mínimo" enabled={lowStockAlert} onToggle={() => setLowStockAlert(!lowStockAlert)} />
          </SettingsSection>

          {/* Save button */}
          <div className="flex justify-end gap-3 pb-4">
            <button className="px-6 py-3 rounded-xl bg-slate-100 text-slate-600 font-semibold hover:bg-slate-200 transition-colors">
              Descartar
            </button>
            <button
              onClick={handleSave}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 text-white font-bold shadow-lg shadow-brand-200 hover:from-brand-600 hover:to-brand-700 transition-all flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              {saved ? '¡Guardado!' : 'Guardar cambios'}
            </button>
          </div>
        </div>
      )}

      {activeTab === 'hardware' && (
        <div className="space-y-6 animate-fade-in">
          {/* Printer */}
          <SettingsSection icon={Printer} title="Impresora de tickets térmicos" subtitle="Conexión con impresoras físicas para emisión de tickets POS">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-slate-800">Impresora del Sistema / Windows</p>
                  <p className="text-xs text-slate-500">
                    Dulzzi se conecta al spooler nativo de Windows para emitir los tickets de venta.
                  </p>
                </div>
                <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-emerald-100 text-emerald-700 border border-emerald-200">
                  Lista para imprimir
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <Field label="Ancho de papel térmico">
                  <select
                    value={paperWidth}
                    onChange={(e) => setPaperWidth(e.target.value as '80mm' | '58mm')}
                    className={`${inputClass} cursor-pointer`}
                  >
                    <option value="80mm">80 mm (Estándar POS / Epson / Star / Xprinter)</option>
                    <option value="58mm">58 mm (Compacta POS / Mini USB)</option>
                  </select>
                </Field>

                <div className="flex flex-col justify-end">
                  <button
                    type="button"
                    onClick={() => printService.printTestTicket(paperWidth)}
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-800 text-white font-semibold text-sm hover:bg-slate-900 transition-all shadow flex items-center justify-center gap-2"
                  >
                    <Printer className="w-4 h-4" />
                    Imprimir ticket de prueba
                  </button>
                </div>
              </div>
            </div>

            <ToggleRow
              icon={Printer}
              label="Impresión automática de tickets"
              description="Lanzar diálogo de impresión automáticamente al confirmar una venta en el POS"
              enabled={autoPrint}
              onToggle={() => setAutoPrint(!autoPrint)}
            />
          </SettingsSection>

          {/* Database Diagnostic for Administrators */}
          <SettingsSection icon={Database} title="Diagnóstico de Base de Datos" subtitle="Prueba de conexión local SQLite (solo administradores)">
            <div className="p-4 rounded-2xl bg-rose-50/20 border border-rose-100 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-800">Motor de Base de Datos SQLite (dulzzi.db)</p>
                  <p className="text-xs text-slate-500">
                    Comprueba el estado de la conexión nativa SQLite, tablas y datos persistidos.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleTestDb}
                  disabled={checkingDb}
                  className="px-4 py-2.5 rounded-xl bg-slate-800 text-white font-semibold text-xs hover:bg-slate-900 transition-all flex items-center gap-2 shrink-0 self-start sm:self-auto shadow-sm"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingDb ? 'animate-spin' : ''}`} />
                  {checkingDb ? 'Comprobando...' : 'Verificar conexión SQLite'}
                </button>
              </div>

              {dbStatus && (
                <div
                  className={`p-3.5 rounded-xl text-xs flex items-start gap-2.5 border ${
                    dbStatus.connected
                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                      : 'bg-rose-50 text-rose-800 border-rose-200'
                  }`}
                >
                  {dbStatus.connected ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-bold">{dbStatus.message}</p>
                    <p className="text-[11px] opacity-80 mt-0.5">
                      Modo: {dbStatus.isNative ? 'Driver SQLite Nativo (Tauri)' : 'Memoria volátil'}
                      {dbStatus.userCount !== undefined ? ` · ${dbStatus.userCount} usuario(s) registrados` : ''}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </SettingsSection>
        </div>
      )}

      </div>
    </div>
  );
}

const inputClass = 'w-full px-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-700 outline-none focus:ring-2 focus:ring-brand-200 transition-all';

function SettingsSection({ icon: Icon, title, subtitle, children }: { icon: typeof Store; title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-brand-50 flex items-center justify-center">
          <Icon className="w-5 h-5 text-brand-600" />
        </div>
        <div>
          <h3 className="text-base font-bold text-slate-800">{title}</h3>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
      </div>
      <div className="p-6 space-y-4">{children}</div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-slate-700 mb-1.5">{label}</label>
      {children}
    </div>
  );
}

function ToggleRow({ icon: Icon, label, description, enabled, onToggle }: { icon: typeof Coins; label: string; description: string; enabled: boolean; onToggle: () => void }) {
  return (
    <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 hover:bg-slate-100/70 transition-colors">
      <div className="flex items-center gap-3">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${enabled ? 'bg-brand-50 text-brand-600' : 'bg-slate-200 text-slate-400'}`}>
          <Icon className="w-5 h-5" />
        </div>
        <div>
          <p className="text-sm font-semibold text-slate-700">{label}</p>
          <p className="text-xs text-slate-400">{description}</p>
        </div>
      </div>
      <button onClick={onToggle} className={`transition-all ${enabled ? 'text-brand-500' : 'text-slate-300'}`}>
        {enabled ? <ToggleRight className="w-10 h-10" /> : <ToggleLeft className="w-10 h-10" />}
      </button>
    </div>
  );
}
