import type { Category, DenominationCount } from '@/types';

export const CATEGORIES: Category[] = [
  'Chocolates',
  'Gomitas',
  'Caramelos',
  'Paletas',
  'Bebidas',
  'A granel',
  'Servicios',
];

export const CATEGORY_COLORS: Record<Category, string> = {
  Chocolates: 'bg-amber-100 text-amber-700 border-amber-200',
  Gomitas: 'bg-pink-100 text-pink-700 border-pink-200',
  Caramelos: 'bg-orange-100 text-orange-700 border-orange-200',
  Paletas: 'bg-rose-100 text-rose-700 border-rose-200',
  Bebidas: 'bg-sky-100 text-sky-700 border-sky-200',
  'A granel': 'bg-emerald-100 text-emerald-700 border-emerald-200',
  Servicios: 'bg-indigo-100 text-indigo-700 border-indigo-200',
};

export const CATEGORY_PILL_BG: Record<Category, string> = {
  Chocolates: 'bg-amber-500',
  Gomitas: 'bg-pink-500',
  Caramelos: 'bg-orange-500',
  Paletas: 'bg-rose-500',
  Bebidas: 'bg-sky-500',
  'A granel': 'bg-emerald-500',
  Servicios: 'bg-indigo-500',
};

// Denominaciones oficiales del boliviano (BOB) para el arqueo de caja
export const BS_DENOMINATIONS: Omit<DenominationCount, 'quantity'>[] = [
  { value: 200, label: 'Bs 200', kind: 'Billete' },
  { value: 100, label: 'Bs 100', kind: 'Billete' },
  { value: 50, label: 'Bs 50', kind: 'Billete' },
  { value: 20, label: 'Bs 20', kind: 'Billete' },
  { value: 10, label: 'Bs 10', kind: 'Billete' },
  { value: 5, label: 'Bs 5', kind: 'Moneda' },
  { value: 2, label: 'Bs 2', kind: 'Moneda' },
  { value: 1, label: 'Bs 1', kind: 'Moneda' },
  { value: 0.5, label: '50 centavos', kind: 'Moneda' },
  { value: 0.2, label: '20 centavos', kind: 'Moneda' },
  { value: 0.1, label: '10 centavos', kind: 'Moneda' },
];

export const DEFAULT_STORE_INFO = {
  name: 'Dulzzi Candy Store',
  branch: 'Sucursal Principal',
  address: 'Av. Ecológica, Tiquipaya · Cochabamba, Bolivia',
  phone: '4-4312345 · 789-01234',
  nit: 'NIT: 123456789',
};
