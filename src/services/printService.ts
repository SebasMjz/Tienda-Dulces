import type { Transaction } from '@/types';
import { DEFAULT_STORE_INFO } from '@/constants';

function printHtmlViaIframe(htmlContent: string) {
  // Use hidden iframe instead of window.open to avoid popup blockers in Tauri / WebView2
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) {
    alert('No se pudo inicializar el servicio de impresión del sistema.');
    iframe.remove();
    return;
  }

  doc.open();
  doc.write(htmlContent);
  doc.close();

  iframe.contentWindow?.focus();
  setTimeout(() => {
    try {
      iframe.contentWindow?.print();
    } catch (e) {
      console.error('Error al imprimir:', e);
    } finally {
      setTimeout(() => {
        iframe.remove();
      }, 2000);
    }
  }, 300);
}

export const printService = {
  printReceipt(transaction: Transaction, paperWidth: '80mm' | '58mm' = '80mm') {
    const itemsHtml = transaction.items
      .map(
        (it) => `
        <tr>
          <td style="padding: 2px 0;">${it.name}</td>
          <td style="text-align: center; padding: 2px 0;">${it.quantity}</td>
          <td style="text-align: right; padding: 2px 0;">Bs ${(it.price * it.quantity).toFixed(2)}</td>
        </tr>`
      )
      .join('');

    const bodyWidth = paperWidth === '58mm' ? '48mm' : '72mm';
    const fontSize = paperWidth === '58mm' ? '11px' : '12px';

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Ticket ${transaction.ticketNumber}</title>
          <style>
            @page {
              size: ${paperWidth} auto;
              margin: 0;
            }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: ${fontSize};
              width: ${bodyWidth};
              margin: 0 auto;
              padding: 8px 4px 20px 4px;
              color: #000;
              background: #fff;
            }
            .text-center { text-align: center; }
            .text-right { text-align: right; }
            .bold { font-weight: bold; }
            .divider { border-top: 1px dashed #000; margin: 6px 0; }
            table { width: 100%; border-collapse: collapse; font-size: 11px; }
            th { border-bottom: 1px dashed #000; padding-bottom: 4px; }
            @media print {
              body { margin: 0 auto; }
            }
          </style>
        </head>
        <body>
          <div class="text-center">
            <h2 style="margin: 0 0 2px 0; font-size: 16px; font-weight: bold;">${DEFAULT_STORE_INFO.name}</h2>
            <div style="font-size: 11px;">${DEFAULT_STORE_INFO.branch}</div>
            <div style="font-size: 10px;">${DEFAULT_STORE_INFO.address}</div>
            <div style="font-size: 10px;">Tel: ${DEFAULT_STORE_INFO.phone}</div>
            <div class="bold" style="font-size: 10px; margin-top: 2px;">NIT: ${DEFAULT_STORE_INFO.nit}</div>
          </div>
          
          <div class="divider"></div>
          
          <div><strong>Ticket:</strong> ${transaction.ticketNumber}</div>
          <div><strong>Fecha:</strong> ${transaction.date} ${transaction.time}</div>
          <div><strong>Cajero:</strong> ${transaction.cashier}</div>
          <div><strong>Estado:</strong> ${transaction.status}</div>

          <div class="divider"></div>

          <table>
            <thead>
              <tr>
                <th style="text-align: left;">Producto</th>
                <th>Cant</th>
                <th style="text-align: right;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${itemsHtml}
            </tbody>
          </table>

          <div class="divider"></div>

          <div style="display: flex; justify-content: space-between;">
            <span>Subtotal:</span>
            <span>Bs ${transaction.subtotal.toFixed(2)}</span>
          </div>
          ${
            transaction.discount > 0
              ? `<div style="display: flex; justify-content: space-between;">
                  <span>Descuento:</span>
                  <span>- Bs ${transaction.discount.toFixed(2)}</span>
                </div>`
              : ''
          }
          <div style="display: flex; justify-content: space-between; font-size: 14px; margin-top: 4px;" class="bold">
            <span>TOTAL:</span>
            <span>Bs ${transaction.total.toFixed(2)}</span>
          </div>

          <div class="divider"></div>

          <div><strong>Método de pago:</strong> ${transaction.paymentMethod}</div>
          ${
            transaction.paymentMethod === 'Efectivo' && transaction.cashReceived !== undefined
              ? `<div>Recibido: Bs ${transaction.cashReceived.toFixed(2)}</div>
                 <div>Cambio: Bs ${(transaction.change ?? 0).toFixed(2)}</div>`
              : ''
          }
          ${
            transaction.paymentReference
              ? `<div>Ref: ${transaction.paymentReference}</div>`
              : ''
          }

          <div class="divider"></div>
          <div class="text-center" style="margin-top: 8px;">
            ¡Gracias por su dulce compra!<br />
            Conserve este ticket para cualquier reclamo
          </div>
          <div style="height: 15px;"></div>
        </body>
      </html>
    `;

    printHtmlViaIframe(htmlContent);
  },

  printTestTicket(paperWidth: '80mm' | '58mm' = '80mm') {
    const bodyWidth = paperWidth === '58mm' ? '48mm' : '72mm';
    const now = new Date().toLocaleString('es-BO');

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Prueba de Impresión Térmica</title>
          <style>
            @page {
              size: ${paperWidth} auto;
              margin: 0;
            }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: 12px;
              width: ${bodyWidth};
              margin: 0 auto;
              padding: 10px 4px 20px 4px;
              color: #000;
              text-align: center;
              background: #fff;
            }
            .divider { border-top: 1px dashed #000; margin: 8px 0; }
            .bold { font-weight: bold; }
          </style>
        </head>
        <body>
          <h2 style="margin: 0 0 4px 0;">*** ${DEFAULT_STORE_INFO.name} ***</h2>
          <div>${DEFAULT_STORE_INFO.branch}</div>
          <div style="font-size: 10px;">${DEFAULT_STORE_INFO.address}</div>
          <div class="divider"></div>
          <div class="bold">PRUEBA DE IMPRESIÓN</div>
          <div style="font-size: 11px; margin-top: 4px;">Formato: Térmica ${paperWidth}</div>
          <div style="font-size: 11px;">Fecha/Hora: ${now}</div>
          <div class="divider"></div>
          <div style="font-size: 11px; text-align: left;">
            1234567890 ABCDEFGHIJKLMNOPQRSTUVWXYZ<br />
            abcdefghijklmnopqrstuvwxyz<br />
            Simbolos: Bs 1,50 · 10% · #*+$/
          </div>
          <div class="divider"></div>
          <div>¡Conexión establecida con Windows!</div>
          <div style="height: 20px;"></div>
        </body>
      </html>
    `;

    printHtmlViaIframe(htmlContent);
  },

  printShiftSummary(shift: any, transactions: Transaction[] = [], paperWidth: '80mm' | '58mm' = '80mm') {
    const bodyWidth = paperWidth === '58mm' ? '48mm' : '72mm';
    const totalSales = transactions.filter((t) => t.status === 'Completado').reduce((s, t) => s + t.total, 0);
    const countCompleted = transactions.filter((t) => t.status === 'Completado').length;
    const countCancelled = transactions.filter((t) => t.status === 'Cancelada').length;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Arqueo de Caja - Dulzzi</title>
          <style>
            @page { size: ${paperWidth} auto; margin: 0; }
            body {
              font-family: 'Courier New', Courier, monospace;
              font-size: 12px;
              width: ${bodyWidth};
              margin: 0 auto;
              padding: 10px 4px 20px 4px;
              color: #000;
              background: #fff;
            }
            .text-center { text-align: center; }
            .divider { border-top: 1px dashed #000; margin: 6px 0; }
            .bold { font-weight: bold; }
            .row { display: flex; justify-content: space-between; margin-bottom: 2px; }
          </style>
        </head>
        <body>
          <div class="text-center">
            <h2 style="margin: 0;">*** ${DEFAULT_STORE_INFO.name} ***</h2>
            <div>${DEFAULT_STORE_INFO.branch}</div>
            <div style="font-size: 10px;">${DEFAULT_STORE_INFO.address}</div>
            <div class="divider"></div>
            <div class="bold" style="font-size: 13px;">RESUMEN DE ARQUEO DE CAJA</div>
          </div>
          <div class="divider"></div>
          <div class="row"><span>Fecha:</span><span>${shift.date}</span></div>
          <div class="row"><span>Cajero:</span><span>${shift.cashier}</span></div>
          <div class="row"><span>Horario:</span><span>${shift.openingTime} - ${shift.closingTime || 'Actual'}</span></div>
          <div class="row"><span>Estado:</span><span>${shift.status}</span></div>
          <div class="divider"></div>
          <div class="row"><span>Fondo Inicial:</span><span>Bs ${shift.openingAmount.toFixed(2)}</span></div>
          <div class="row"><span>Efectivo Esperado:</span><span>Bs ${(shift.expectedCash ?? 0).toFixed(2)}</span></div>
          <div class="row"><span>Efectivo Contado:</span><span>Bs ${(shift.countedCash ?? 0).toFixed(2)}</span></div>
          <div class="row bold"><span>Diferencia Efec.:</span><span>Bs ${(shift.difference ?? 0).toFixed(2)}</span></div>
          <div class="divider"></div>
          <div class="row"><span>Ventas Totales:</span><span class="bold">Bs ${totalSales.toFixed(2)}</span></div>
          <div class="row"><span>Tickets Cobrados:</span><span>${countCompleted}</span></div>
          <div class="row"><span>Tickets Anulados:</span><span>${countCancelled}</span></div>
          ${shift.notes ? `<div class="divider"></div><div><strong>Obs:</strong> ${shift.notes}</div>` : ''}
          <div class="divider"></div>
          <div class="text-center" style="font-size: 11px; margin-top: 8px;">
            Firma Cajero __________________<br/><br/>
            Firma Supervisor ______________
          </div>
          <div style="height: 25px;"></div>
        </body>
      </html>
    `;
    printHtmlViaIframe(htmlContent);
  },
};

