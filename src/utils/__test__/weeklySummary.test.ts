import { expect, it } from 'vitest';
import type { Movement } from '../../types';
import { weeklySummary } from '../weeklySummary';
import { readWork } from '../workRecords';
import { buildRouteStops, directionsLinks, routeExpense } from '../workRoutes';

const movement = (record: Partial<Movement>): Movement => ({
    id: 'entry', userId: 'owner', date: '2026-12-09', createdAt: '', account: 'myd', type: 'expense',
    category: 'Materiales', amount: 0, description: '', ...record,
});

it('reconcilia el saldo y las gráficas sin sumar transferencias ni gastos de la otra caja', () => {
    const rows = [
        movement({ id: 'opening', financeKind: 'opening', amount: 400, date: '2026-12-06', type: 'income' }),
        movement({ id: 'collected', source: 'work-payment', workId: 'job', amount: 120, type: 'income' }),
        movement({ id: 'draw', financeKind: 'owner-draw', amount: 30 }),
        movement({ id: 'personal', financeKind: 'owner-draw', amount: 30, type: 'income', account: 'household' }),
        movement({ id: 'purchase', financeKind: 'purchase', amount: 90, creditor: 'Proveedor' }),
        movement({ id: 'first', financeKind: 'settlement', settlementFor: 'purchase', amount: 20, category: 'Pago conciliado' }),
        movement({ id: 'future', financeKind: 'settlement', settlementFor: 'purchase', amount: 70, date: '2026-12-15' }),
    ];
    const model = weeklySummary(rows, [], [readWork('job', { startDate: '2026-12-07', agreedBudget: 200, collectedAmount: 10 })],
        [], [], { start: '2026-12-07', end: '2026-12-13' });
    expect(model).toMatchObject({ income: 120, expenses: 20, net: 100, balance: 470, receivable: 70, purchasePayable: 70 });
    expect(model.chart).toMatchObject({ income: 120, expenses: 20, transfers: -30, opening: 400, balance: 470,
        byCategory: [{ name: 'Materiales', amount: 20 }] });
    expect(model.chart.trend.at(-1)).toEqual({ date: '2026-12-13', amount: 470 });
});

it('comparte una parada entre trabajos de la misma dirección y conserva el orden de Maps', () => {
    const jobs = [
        ['b', 'Avenida Colón Nro 120', 'Córdoba'],
        ['a', 'Av. Colón 120', 'Córdoba'],
        ['c', 'Av. Colón 120', 'Villa Allende'],
    ].map(([id, address, locality]) => readWork(id, { userId: 'owner', name: id, address, locality, createdAt: '2026-12-09' }));
    const stops = buildRouteStops(jobs, ['c', 'b', 'a', 'b']);
    expect(stops.map(({ jobs }) => jobs.map(({ id }) => id))).toEqual([['c'], ['b', 'a']]);
    const maps = new URL(directionsLinks('Depósito, Córdoba', stops)[0]);
    expect(maps.searchParams.get('origin')).toBe('Depósito, Córdoba');
    expect(maps.searchParams.get('waypoints')).toContain('Villa Allende');
    expect(maps.searchParams.get('destination')).toContain('Córdoba');
    expect(routeExpense(movement({ category: 'Movilidad', subcategoryId: 'fuel' }))).toBe(true);
    expect(routeExpense(movement({ category: 'Combustible', account: 'household' }))).toBe(false);
});
