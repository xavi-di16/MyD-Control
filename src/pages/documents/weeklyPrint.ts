import type { WeeklySummary } from '../../utils/weeklySummary.js';
import { trendPoints } from '../../utils/financeCharts.js';

export const weeklyPrintData = (summary: WeeklySummary) => ({
    chart: summary.chart, points: trendPoints(summary.chart.trend),
    works: summary.works, employees: summary.employees, suppliers: summary.suppliers,
    receivable: summary.receivable, payrollPayable: summary.payrollPayable, purchasePayable: summary.purchasePayable,
});

export const renderWeeklyPrint = (document: Document, summary: ReturnType<typeof weeklyPrintData>) => {
    document.getElementById('myd-weekly-charts')?.remove();
    const root = document.createElement('section');
    root.id = 'myd-weekly-charts';
    root.style.cssText = 'font: 12px Arial, sans-serif; color:#151515; margin:0 0 22px; line-height:1.35;';
    const output = {
        currency(amount: number) {
            return '$' + amount.toLocaleString('es-AR', { maximumFractionDigits: 2 });
        },
        text(tag: string, value: string, style = '') {
            const node = document.createElement(tag);
            node.textContent = value;
            node.style.cssText = style;
            return node;
        },
        heading(value: string) {
            return this.text('h2', value, 'font-size:15px; margin:14px 0 7px; break-after:avoid');
        },
        table(title: string, columns: string[], rows: string[][]) {
            root.append(this.heading(title));
            if (!rows.length) { root.append(this.text('p', 'Sin registros para este período.')); return; }
            const element = document.createElement('table');
            element.style.cssText = 'width:100%; border-collapse:collapse; margin-bottom:10px; font-size:11px;';
            const thead = element.createTHead().insertRow();
            for (const label of columns) thead.append(this.text('th', label, 'text-align:left; background:#eee; padding:4px;'));
            const body = element.createTBody();
            for (const row of rows) {
                const tr = body.insertRow();
                tr.style.breakInside = 'avoid';
                for (const value of row) tr.append(this.text('td', value, 'border-bottom:1px solid #ddd; padding:4px; overflow-wrap:anywhere;'));
            }
            root.append(element);
        },
        bars(title: string, rows: { name: string; amount: number }[]) {
            root.append(this.heading(title));
            const max = Math.max(1, ...rows.map(({ amount }) => amount));
            if (!rows.length) root.append(this.text('p', 'Sin egresos para este período.'));
            for (const row of rows) {
                const chart = document.createElement('div');
                chart.style.cssText = 'margin:3px 0 7px; break-inside:avoid;';
                chart.append(this.text('p', row.name + ' · ' + this.currency(row.amount), 'margin:0 0 2px; font-weight:600;'));
                const bar = document.createElement('div');
                bar.style.cssText = 'height:5px; background:#c59100; width:' + row.amount / max * 100 + '%;';
                chart.append(bar); root.append(chart);
            }
        },
    };
    const { chart } = summary;
    output.bars('Ingresos y egresos · Caja MYD', [{ name: 'Ingresos', amount: chart.income }, { name: 'Egresos', amount: chart.expenses }]);
    output.bars('Gastos por rubro', chart.byCategory);
    root.append(output.heading('Evolución del saldo'));
    root.append(output.text('p', 'Saldo anterior ' + output.currency(chart.opening) + ' · Transferencias netas ' + output.currency(chart.transfers)
        + ' · Saldo al cierre ' + output.currency(chart.balance)));
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 300 86');
    svg.setAttribute('style', 'width:100%; height:90px; background:#f5f5f5; break-inside:avoid;');
    const line = document.createElementNS(ns, 'polyline');
    line.setAttribute('fill', 'none'); line.setAttribute('stroke', '#a77700'); line.setAttribute('stroke-width', '2');
    line.setAttribute('points', summary.points.map(({ x, y }) => x + ',' + y).join(' '));
    svg.append(line);
    root.append(svg);
    output.table('Saldos exactos', ['Fecha', 'Saldo'], chart.trend.map(({ date, amount }) => [
        date.length === 7 ? date.slice(5) + '/' + date.slice(0, 4) : date.split('-').reverse().join('/'), output.currency(amount),
    ]));
    output.table('Obras y trabajos · Por cobrar ' + output.currency(summary.receivable), ['Trabajo', 'Cliente', 'Presupuestado', 'Cobrado', 'Pendiente'],
        summary.works.map((row) => [row.name, row.client, output.currency(row.budget), output.currency(row.collected), output.currency(row.pending)]));
    output.table('Empleados y jornales · Por pagar ' + output.currency(summary.payrollPayable), ['Persona', 'Jornadas', 'Costo de asistencia', 'Pendiente'],
        summary.employees.map((row) => [row.name + (row.owner ? ' · Propietario' : ''), String(row.days), output.currency(row.labor), output.currency(row.pending)]));
    output.table('Compras pendientes · Por pagar ' + output.currency(summary.purchasePayable), ['Proveedor o tarjeta', 'Compra', 'Saldo'],
        summary.suppliers.map((row) => [row.name, row.description, output.currency(row.pending)]));
    document.getElementById('outReportText')?.before(root);
};
