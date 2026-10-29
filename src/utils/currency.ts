// Utilidades de moneda boliviana (Bs) - Sistema de Punto de Venta Dulzzi.
// Precios finales en bolivianos (BOB): total = subtotal − descuento.
export const CURRENCY_SYMBOL = 'Bs';
export const CURRENCY_CODE = 'BOB';

export function formatBs(value: number, decimals = 2): string {
  const n = Number.isFinite(value) ? value : 0;
  return `Bs ${n.toLocaleString('es-BO', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function formatBsShort(value: number): string {
  const n = Number.isFinite(value) ? value : 0;
  return `Bs ${n.toLocaleString('es-BO', { maximumFractionDigits: 0 })}`;
}
