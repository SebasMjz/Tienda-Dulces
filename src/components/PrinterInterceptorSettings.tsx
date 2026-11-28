import { useState, useEffect } from 'react';
import {
  Printer,
  RefreshCw,
  CheckCircle2,
  Sliders,
  DollarSign,
  FileText,
  Palette,
  Play,
  Save,
  Clock,
  Zap,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  Trash2,
  Ban,
} from 'lucide-react';
import type { PrinterConfig, PaymentMethod } from '@/types';
import { printInterceptorService } from '@/services/printInterceptorService';

interface SystemPrinterItem {
  name: string;
  is_default: boolean;
  is_online: boolean;
}

export function PrinterInterceptorSettings() {
  const [loading, setLoading] = useState(false);
  const [printers, setPrinters] = useState<SystemPrinterItem[]>([]);
  const [configs, setConfigs] = useState<Record<string, PrinterConfig>>({});
  const [expandedPrinters, setExpandedPrinters] = useState<Record<string, boolean>>({});
  const [savedSuccess, setSavedSuccess] = useState<string | null>(null);
  const [pendingCount, setPendingCount] = useState<number>(0);
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState<string | null>(null);

  // Estados del simulador
  const [simPrinter, setSimPrinter] = useState<string>('');
  const [simDocName, setSimDocName] = useState('Informe-Final.pdf');
  const [simPages, setSimPages] = useState<number>(3);
  const [simIsColor, setSimIsColor] = useState<boolean>(true);
  const [simPaper, setSimPaper] = useState<'Carta' | 'Oficio' | 'Otro'>('Carta');

  const loadData = async () => {
    setLoading(true);
    try {
      const [sysPrinters, savedConfigs, pending] = await Promise.all([
        printInterceptorService.getSystemPrinters(),
        printInterceptorService.getConfigs(),
        printInterceptorService.getPendingCount(),
      ]);

      setPrinters(sysPrinters);
      setPendingCount(pending);
      if (sysPrinters.length > 0 && !simPrinter) {
        setSimPrinter(sysPrinters[0].name);
      }

      const map: Record<string, PrinterConfig> = {};
      for (const p of sysPrinters) {
        const found = savedConfigs.find((c) => c.printerName.toLowerCase() === p.name.toLowerCase());
        if (found) {
          map[p.name] = found;
        } else {
          map[p.name] = {
            id: `cfg_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            printerName: p.name,
            isEnabled: false,
            mode: 'pending',
            priceBwLetter: 0.50,
            priceColorLetter: 1.50,
            priceBwLegal: 0.70,
            priceColorLegal: 2.00,
            priceBwOther: 1.00,
            priceColorOther: 3.00,
            defaultPaymentMethod: 'Efectivo',
            updatedAt: new Date().toISOString(),
          };
        }
      }
      setConfigs(map);
    } catch (err) {
      console.error('Error cargando impresoras:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpdateConfig = (printerName: string, updates: Partial<PrinterConfig>) => {
    setConfigs((prev) => {
      const current = prev[printerName];
      if (!current) return prev;
      return {
        ...prev,
        [printerName]: {
          ...current,
          ...updates,
          updatedAt: new Date().toISOString(),
        },
      };
    });
  };

  const handleTogglePrinter = async (printerName: string, enabled: boolean) => {
    const current = configs[printerName];
    if (!current) return;
    const updated: PrinterConfig = {
      ...current,
      isEnabled: enabled,
      updatedAt: new Date().toISOString(),
    };
    setConfigs((prev) => ({
      ...prev,
      [printerName]: updated,
    }));
    try {
      await printInterceptorService.saveConfig(updated);
      await printInterceptorService.syncMonitoredPrinters();
      setSavedSuccess(printerName);
      setTimeout(() => setSavedSuccess(null), 2500);
    } catch (err) {
      console.error('Error guardando estado de impresora:', err);
    }
  };

  const handleSavePrinter = async (printerName: string) => {
    const cfg = configs[printerName];
    if (!cfg) return;
    try {
      await printInterceptorService.saveConfig(cfg);
      await printInterceptorService.syncMonitoredPrinters();
      setSavedSuccess(printerName);
      setTimeout(() => setSavedSuccess(null), 2500);
    } catch (err) {
      console.error('Error guardando configuración de impresora:', err);
    }
  };

  const handleVoidAllPending = async () => {
    const ok = window.confirm('¿Deseas marcar todos los trabajos pendientes como ANULADOS? Ninguno será eliminado.');
    if (!ok) return;
    try {
      await printInterceptorService.discardAllPending();
      setPendingCount(0);
    } catch (err) {
      console.error('Error anulando cola de impresiones:', err);
    }
  };

  const isExpanded = (printerName: string) => {
    if (expandedPrinters[printerName] !== undefined) {
      return expandedPrinters[printerName];
    }
    return true;
  };

  const handleSimulatePrint = async () => {
    if (!simPrinter) return;
    setSimulating(true);
    setSimResult(null);
    try {
      const res = await printInterceptorService.handleCapturedJob(
        {
          jobId: Math.floor(1000 + Math.random() * 9000),
          printerName: simPrinter,
          documentName: simDocName || 'Documento sin título',
          pages: Number(simPages) || 1,
          isColor: simIsColor,
          paperSize: simPaper,
        },
        true
      );

      printInterceptorService.getPendingCount().then(setPendingCount);

      if (!res.handled) {
        setSimResult(
          `La impresora "${simPrinter}" no está habilitada. Actívala arriba para que capture impresiones.`
        );
      } else if (res.mode === 'direct') {
        setSimResult(
          `✅ Venta directa procesada con éxito: Ticket #${res.transaction?.ticketNumber} por Bs ${res.transaction?.total.toFixed(2)}.`
        );
      } else {
        setSimResult(
          `🔔 ¡Alerta disparada! Trabajo registrado en la Cola de Cobro por Bs ${res.job?.totalPrice.toFixed(2)}. Revisa la notificación emergente en pantalla para registrarlo o cobrarlo.`
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      setSimResult(`Error al simular impresión: ${msg}`);
    } finally {
      setSimulating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabecera */}
      <div className="bg-gradient-to-r from-indigo-900 to-purple-900 rounded-3xl p-6 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-10 -translate-y-10 w-64 h-64 bg-indigo-500/20 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center border border-white/20 shadow-inner">
              <Printer className="w-7 h-7 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xl font-bold tracking-tight">Interceptor de Impresiones & Copiado</h3>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Windows Spooler
                </span>
              </div>
              <p className="text-sm text-indigo-200 mt-1 max-w-2xl leading-relaxed">
                Captura trabajos de impresión generados fuera del sistema (Word, PDF, Navegador) en tiempo real,
                clasifica por color y tamaño de papel, y genera ventas automáticas o pedidos pendientes de cobro.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="self-start md:self-center px-4 py-2.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-semibold text-sm backdrop-blur-md border border-white/20 transition-all flex items-center gap-2 shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Escanear Impresoras
          </button>
        </div>
      </div>

      {/* Banner de trabajos pendientes si existen */}
      {pendingCount > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 rounded-3xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-900 shadow-sm animate-fade-in">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-amber-200/70 flex items-center justify-center text-amber-800 shrink-0">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-sm font-bold">Hay {pendingCount} trabajo(s) en espera de cobro en el Terminal POS</p>
              <p className="text-xs text-amber-700">
                Las impresiones capturadas se declaran y cobran en el Punto de Venta. No se eliminan; puedes anular la cola si no correspondieron a clientes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleVoidAllPending}
            className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-md shadow-rose-600/20 transition-all flex items-center gap-2 shrink-0 self-start sm:self-auto cursor-pointer"
          >
            <Ban className="w-4 h-4" />
            Anular pendientes
          </button>
        </div>
      )}

      {/* Lista de impresoras detectadas */}
      <div className="space-y-4">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <Sliders className="w-4 h-4 text-indigo-600" />
            Impresoras Disponibles en el Sistema ({printers.length})
          </h4>
          <span className="text-xs text-slate-500">
            Cada impresora puede tener sus propias tarifas y modo de cobro
          </span>
        </div>

        {printers.length === 0 ? (
          <div className="p-8 text-center bg-white rounded-3xl border border-slate-200 shadow-sm space-y-3">
            <Printer className="w-12 h-12 text-slate-300 mx-auto" />
            <p className="text-slate-600 font-semibold">No se detectaron impresoras instaladas en Windows.</p>
            <p className="text-xs text-slate-400">
              Asegúrate de que tus impresoras estén conectadas y visibles en el Panel de Control de Windows.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5">
            {printers.map((p) => {
              const cfg = configs[p.name];
              if (!cfg) return null;
              const isEnabled = cfg.isEnabled;
              const isSaved = savedSuccess === p.name;
              const expanded = isExpanded(p.name);

              return (
                <div
                  key={p.name}
                  className={`bg-white rounded-3xl border transition-all duration-300 shadow-sm ${
                    isEnabled
                      ? 'border-indigo-200 ring-2 ring-indigo-500/10'
                      : 'border-slate-200 opacity-90'
                  }`}
                >
                  {/* Encabezado de la tarjeta */}
                  <div className="p-5 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div
                        className={`w-11 h-11 rounded-2xl flex items-center justify-center transition-colors ${
                          isEnabled
                            ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Printer className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h5 className="font-bold text-slate-900 text-base">{p.name}</h5>
                          {p.is_default && (
                            <span className="px-2 py-0.5 text-[10px] font-bold rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                              Predeterminada
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded-full ${
                              p.is_online
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {p.is_online ? 'En Línea' : 'Desconectada'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {isEnabled
                            ? '🟢 Captura de ventas activa · Se auditan todas las impresiones enviadas'
                            : '⚪ Monitoreo desactivado para esta impresora'}
                        </p>
                      </div>
                    </div>

                    {/* Toggle de activación y botón de expandir */}
                    <div className="flex items-center gap-3 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedPrinters((prev) => ({
                            ...prev,
                            [p.name]: !expanded,
                          }))
                        }
                        className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <span>{expanded ? 'Ocultar tarifas' : 'Configurar tarifas'}</span>
                        {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>

                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isEnabled}
                          onChange={(e) => handleTogglePrinter(p.name, e.target.checked)}
                          className="sr-only peer"
                        />
                        <div className="w-12 h-6 bg-slate-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                      </label>
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded-md ${
                          isEnabled ? 'bg-indigo-50 text-indigo-700 border border-indigo-200' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {isEnabled ? 'Activada' : 'Inactiva'}
                      </span>
                    </div>
                  </div>

                  {/* Panel de configuración expandible */}
                  {expanded && (
                    <div className="p-6 space-y-6 bg-slate-50/50 rounded-b-3xl">
                      {!isEnabled && (
                        <div className="p-3.5 rounded-2xl bg-slate-100/90 border border-slate-200 flex items-center gap-2.5 text-xs text-slate-600">
                          <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
                          <span>
                            Impresora actualmente <strong>inactiva</strong>. El monitoreo de impresiones está pausado. Puedes ajustar sus tarifas a continuación y activar el interruptor superior cuando desees ponerla en marcha.
                          </span>
                        </div>
                      )}

                      {/* Modo de comportamiento */}
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
                          Comportamiento al Detectar Impresión
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => handleUpdateConfig(p.name, { mode: 'pending' })}
                            className={`p-4 rounded-2xl border text-left transition-all ${
                              cfg.mode === 'pending'
                                ? 'bg-indigo-50 border-indigo-400 ring-2 ring-indigo-500/20 shadow-sm'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                              <Clock className="w-4 h-4 text-indigo-600" />
                              Cola de Cobro Pendiente
                              <span className="ml-auto text-[10px] bg-indigo-200 text-indigo-800 px-2 py-0.5 rounded-full font-bold">
                                Recomendado
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                              Crea una orden en espera en el Punto de Venta (POS). El cajero visualiza la notificación, declara si el cliente paga en Efectivo, Tarjeta o QR y cobra la venta.
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleUpdateConfig(p.name, { mode: 'direct' })}
                            className={`p-4 rounded-2xl border text-left transition-all ${
                              cfg.mode === 'direct'
                                ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-500/20 shadow-sm'
                                : 'bg-white border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                              <Zap className="w-4 h-4 text-purple-600" />
                              Facturación Directa Automática
                            </div>
                            <p className="text-xs text-slate-500 mt-1.5 leading-relaxed">
                              Cierra la venta de inmediato y registra el cobro en el turno actual con el método de pago
                              predeterminado configurado, de forma 100% desatendida.
                            </p>
                          </button>
                        </div>
                      </div>

                      {/* Método de pago para modo directo */}
                      {cfg.mode === 'direct' && (
                        <div className="max-w-xs">
                          <label className="block text-xs font-bold text-slate-700 mb-1.5">
                            Método de Pago Predeterminado
                          </label>
                          <select
                            value={cfg.defaultPaymentMethod}
                            onChange={(e) =>
                              handleUpdateConfig(p.name, {
                                defaultPaymentMethod: e.target.value as PaymentMethod,
                              })
                            }
                            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                          >
                            <option value="Efectivo">Efectivo</option>
                            <option value="QR/Transferencia">QR / Transferencia</option>
                            <option value="Tarjeta">Tarjeta</option>
                          </select>
                        </div>
                      )}

                      {/* Matriz de tarifas */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                            <DollarSign className="w-4 h-4 text-emerald-600" />
                            Matriz de Tarifas por Página (Bs)
                          </label>
                          <span className="text-xs text-slate-500 font-medium">
                            Tarifas unitarias por hoja según color y tamaño
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          {/* Carta */}
                          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                            <div className="flex items-center gap-2 font-bold text-sm text-slate-800 pb-2 border-b border-slate-100">
                              <FileText className="w-4 h-4 text-slate-500" />
                              Tamaño Carta (Letter) / A4
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                   B/N (Bs)
                                </label>
                                <input
                                  type="number"
                                  step="0.10"
                                  min="0"
                                  value={cfg.priceBwLetter}
                                  onChange={(e) =>
                                    handleUpdateConfig(p.name, { priceBwLetter: parseFloat(e.target.value) || 0 })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 font-mono text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-indigo-600 mb-1 flex items-center gap-1">
                                  <Palette className="w-3 h-3" /> Color (Bs)
                                </label>
                                <input
                                  type="number"
                                  step="0.10"
                                  min="0"
                                  value={cfg.priceColorLetter}
                                  onChange={(e) =>
                                    handleUpdateConfig(p.name, { priceColorLetter: parseFloat(e.target.value) || 0 })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 font-mono text-sm font-bold text-indigo-700 bg-indigo-50/30 focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Oficio */}
                          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                            <div className="flex items-center gap-2 font-bold text-sm text-slate-800 pb-2 border-b border-slate-100">
                              <FileText className="w-4 h-4 text-slate-500" />
                              Tamaño Oficio (Legal)
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  B/N (Bs)
                                </label>
                                <input
                                  type="number"
                                  step="0.10"
                                  min="0"
                                  value={cfg.priceBwLegal}
                                  onChange={(e) =>
                                    handleUpdateConfig(p.name, { priceBwLegal: parseFloat(e.target.value) || 0 })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 font-mono text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-indigo-600 mb-1 flex items-center gap-1">
                                  <Palette className="w-3 h-3" /> Color (Bs)
                                </label>
                                <input
                                  type="number"
                                  step="0.10"
                                  min="0"
                                  value={cfg.priceColorLegal}
                                  onChange={(e) =>
                                    handleUpdateConfig(p.name, { priceColorLegal: parseFloat(e.target.value) || 0 })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 font-mono text-sm font-bold text-indigo-700 bg-indigo-50/30 focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                            </div>
                          </div>

                          {/* Especial / A3 / Doble Carta */}
                          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                            <div className="flex items-center gap-2 font-bold text-sm text-slate-800 pb-2 border-b border-slate-100">
                              <FileText className="w-4 h-4 text-slate-500" />
                              Especial / Doble Carta / A3
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                                  B/N (Bs)
                                </label>
                                <input
                                  type="number"
                                  step="0.10"
                                  min="0"
                                  value={cfg.priceBwOther}
                                  onChange={(e) =>
                                    handleUpdateConfig(p.name, { priceBwOther: parseFloat(e.target.value) || 0 })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-slate-200 font-mono text-sm font-bold text-slate-800 focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-indigo-600 mb-1 flex items-center gap-1">
                                  <Palette className="w-3 h-3" /> Color (Bs)
                                </label>
                                <input
                                  type="number"
                                  step="0.10"
                                  min="0"
                                  value={cfg.priceColorOther}
                                  onChange={(e) =>
                                    handleUpdateConfig(p.name, { priceColorOther: parseFloat(e.target.value) || 0 })
                                  }
                                  className="w-full px-3 py-1.5 rounded-lg border border-indigo-200 font-mono text-sm font-bold text-indigo-700 bg-indigo-50/30 focus:outline-none focus:border-indigo-500"
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Botón guardar */}
                      <div className="flex items-center justify-between pt-2">
                        <div className="text-xs text-slate-400">
                          {isSaved && (
                            <span className="text-emerald-600 font-bold flex items-center gap-1 animate-fade-in">
                              <CheckCircle2 className="w-4 h-4" /> Parámetros guardados y sincronizados correctamente
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleSavePrinter(p.name)}
                          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm shadow-md shadow-indigo-600/20 transition-all flex items-center gap-2 cursor-pointer"
                        >
                          <Save className="w-4 h-4" />
                          Guardar Parámetros de {p.name}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Simulador Interactivo de Impresiones */}
      <div className="bg-white rounded-3xl p-6 border border-slate-200 shadow-sm space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div>
            <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Play className="w-5 h-5 text-purple-600" />
              Simulador de Captura de Impresión (Prueba sin gasto de papel)
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Envía un evento de impresión simulado al interceptor para verificar la respuesta del sistema POS.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Impresora Receptora</label>
            <select
              value={simPrinter}
              onChange={(e) => setSimPrinter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-white"
            >
              {printers.map((p) => (
                <option key={p.name} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre Documento</label>
            <input
              type="text"
              value={simDocName}
              onChange={(e) => setSimDocName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Páginas</label>
            <input
              type="number"
              min="1"
              value={simPages}
              onChange={(e) => setSimPages(parseInt(e.target.value) || 1)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono font-bold"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Modo Color</label>
            <select
              value={simIsColor ? 'color' : 'bn'}
              onChange={(e) => setSimIsColor(e.target.value === 'color')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-white"
            >
              <option value="color">🎨 Color</option>
              <option value="bn">📄 Blanco y Negro</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Tamaño de Papel</label>
            <select
              value={simPaper}
              onChange={(e) => setSimPaper(e.target.value as 'Carta' | 'Oficio' | 'Otro')}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-medium bg-white"
            >
              <option value="Carta">Carta (Letter)</option>
              <option value="Oficio">Oficio (Legal)</option>
              <option value="Otro">Especial / A4</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <div className="flex-1 text-xs">
            {simResult && (
              <div
                className={`p-3 rounded-xl border font-medium ${
                  simResult.includes('❌') || simResult.includes('Error') || simResult.includes('no está habilitada')
                    ? 'bg-amber-50 border-amber-200 text-amber-800'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                {simResult}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleSimulatePrint}
            disabled={simulating || !simPrinter}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm shadow transition-all flex items-center justify-center gap-2"
          >
            <Play className={`w-4 h-4 ${simulating ? 'animate-spin' : ''}`} />
            Disparar Simulación de Impresión
          </button>
        </div>
      </div>
    </div>
  );
}
