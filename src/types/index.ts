export type Category = string;

export interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string;
  category: Category;
  cost: number;
  price: number;
  stock: number;
  minStock: number;
  emoji: string;
  color: string;
  isService?: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export type PaymentMethod = 'Efectivo' | 'Tarjeta' | 'QR/Transferencia';

export interface EnabledPayments {
  cash: boolean;
  card: boolean;
  qr: boolean;
}

export const ALL_PAYMENTS_ON: EnabledPayments = { cash: true, card: true, qr: true };

export type TransactionStatus = 'Completado' | 'Anulado' | 'Cancelada';

export interface Transaction {
  id: string;
  ticketNumber: string;
  date: string;
  time: string;
  cashier: string;
  items: { name: string; quantity: number; price: number }[];
  subtotal: number;
  discount: number;
  total: number;
  paymentMethod: PaymentMethod;
  cashReceived?: number;
  change?: number;
  paymentReference?: string;
  status: TransactionStatus;
  shiftId?: string;
  cancelReason?: string;
  cancelledAt?: string;
  cancelledBy?: string;
  saleType?: 'standard' | 'print_auto' | 'print_manual';
  externalJobRef?: string;
}

export type PrintJobPaperSize = 'Carta' | 'Oficio' | 'Doble Carta' | 'A4' | 'Otro';

export interface PrinterConfig {
  id: string;
  printerName: string;
  isEnabled: boolean;
  mode: 'direct' | 'pending';
  priceBwLetter: number;
  priceColorLetter: number;
  priceBwLegal: number;
  priceColorLegal: number;
  priceBwOther: number;
  priceColorOther: number;
  defaultPaymentMethod: PaymentMethod;
  updatedAt: string;
}

export type PendingPrintJobStatus = 'pending' | 'billed' | 'discarded' | 'anulada';

export interface PendingPrintJob {
  id: string;
  jobId: number;
  printerName: string;
  documentName: string;
  pages: number;
  isColor: boolean;
  paperSize: PrintJobPaperSize;
  unitPrice: number;
  totalPrice: number;
  productId: string;
  productName: string;
  timestamp: string;
  status: PendingPrintJobStatus;
  transactionId?: string;
  shiftId?: string;
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  user: string;
  action: string;
  details: string;
  entityType?: 'transaction' | 'shift' | 'product' | 'system' | 'print_job';
  entityId?: string;
}

export interface StockEntry {
  id: string;
  productId: string;
  productName: string;
  date: string;
  time: string;
  quantity: number;
  previousStock: number;
  newStock: number;
  previousCost: number;
  newCost: number;
  previousPrice: number;
  newPrice: number;
  note?: string;
  user: string;
}

export type View = 'pos' | 'inventory' | 'sales' | 'cash' | 'movements' | 'reports' | 'users' | 'settings';

export type StockStatus = 'Normal' | 'Bajo stock' | 'Agotado';

export type Role = 'Administrador' | 'Vendedor' | 'Cajero';

export interface User {
  id: string;
  name: string;
  username: string;
  password: string;
  role: Role;
  branch: string;
  cashRegister: string;
  active: boolean;
  lastLogin: string;
  avatarColor: string;
}

export type CashShiftStatus = 'Abierta' | 'Cerrada';

export interface CashMovement {
  id: string;
  time: string;
  type: 'Venta' | 'Ingreso' | 'Retiro' | 'Gasto' | 'Fondo inicial';
  movementKind?: 'dinero' | 'producto';
  productId?: string;
  productName?: string;
  quantity?: number;
  productCost?: number;
  description: string;
  notes?: string;
  paymentMethod?: PaymentMethod;
  amount: number; // positivo = entrada, negativo = salida
  user: string;
}

export interface DenominationCount {
  value: number;
  label: string;
  kind: 'Billete' | 'Moneda';
  quantity: number;
}

export interface CashShift {
  id: string;
  cashRegister: string;
  branch: string;
  cashier: string;
  cashierId: string;
  date: string;
  openingTime: string;
  closingTime?: string;
  openingAmount: number;
  status: CashShiftStatus;
  movements: CashMovement[];
  countedCash?: number;
  countedCard?: number;
  countedQr?: number;
  cardReference?: string;
  qrReference?: string;
  denominationBreakdown?: DenominationCount[];
  notes?: string;
  expectedCash?: number;
  expectedCard?: number;
  expectedQr?: number;
  cardDifference?: number;
  qrDifference?: number;
  difference?: number;
}
