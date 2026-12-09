import type { Movement } from '../../types';
import { movementCategory, paymentLabels } from '../../utils/financeCatalog';
import { cashCents } from '../../utils/financeLedger';

export function downloadFinance(filename: string, content: string, type: string) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportLedger(movements: Movement[]) {
    const cell = (value: string | number) => '"' + (typeof value === 'number' ? value.toLocaleString('es-AR', { useGrouping: false, maximumFractionDigits: 2 })
        : (/^[=+@-]/.test(value.trimStart()) || /^[\t\r\n]/.test(value) ? "'" + value : value)).replaceAll('"', '""') + '"';
    const rows = movements.map((movement) => {
        const category = movementCategory(movement);
        return [movement.date, category.label, category.subcategory ?? '', movement.description, movement.creditor ?? '',
            movement.paymentMethod ? paymentLabels[movement.paymentMethod] : '', movement.amount, cashCents(movement) / 100];
    });
    const header = ['Fecha', 'Categoría', 'Subcategoría', 'Concepto', 'Acreedor', 'Medio de pago', 'Importe', 'Impacto en caja'];
    downloadFinance('movimientos-myd.csv', '\uFEFFsep=;\r\n' + [header, ...rows].map((row) => row.map(cell).join(';')).join('\r\n'),
        'text/csv;charset=utf-8');
}
