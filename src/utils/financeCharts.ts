import type { Movement } from '../types/index.js';
import { addDays, isCalendarDate } from './attendance.js';
import { movementCategory } from './financeCatalog.js';
import { cashCents, isCashActivity } from './financeLedger.js';
import type { ReportingPeriod } from './companySummary.js';

export function financeCharts(movements: Movement[], period: ReportingPeriod) {
    const { start, end } = period;
    const rows = movements.filter((row) => isCalendarDate(row.date) && row.date <= end);
    const purchase = new Map(rows.filter((row) => row.financeKind === 'purchase').map((row) => [row.id, row]));
    const buckets = new Map<string, number>();
    const byCategory = new Map<string, number>();
    const monthly = start < addDays(end, -44);
    let initial = 0, income = 0, expenses = 0, transfers = 0;
    for (const row of rows) {
        const delta = cashCents(row);
        if (row.date < start) { initial += delta; continue; }
        const date = monthly ? row.date.slice(0, 7) : row.date;
        buckets.set(date, (buckets.get(date) ?? 0) + delta);
        if (row.financeKind === 'transfer' || row.financeKind === 'owner-draw') transfers += delta;
        if (!isCashActivity(row)) continue;
        if (delta > 0) income += delta;
        if (delta < 0) {
            expenses -= delta;
            const category = movementCategory(purchase.get(row.settlementFor ?? '') ?? row);
            const name = [category.label, category.subcategory].filter(Boolean).join(' · ');
            byCategory.set(name, (byCategory.get(name) ?? 0) - delta);
        }
    }
    const first = monthly ? start.slice(0, 7) : start;
    const last = monthly ? end.slice(0, 7) : end;
    const dates = new Set([first, last, ...buckets.keys()]);
    if (!monthly && isCalendarDate(start)) {
        for (let day = start; day <= end; day = addDays(day, 1)) dates.add(day);
    }
    let balance = initial;
    const trend = [...dates].sort().filter(Boolean).map((date) => {
        balance += buckets.get(date) ?? 0;
        return { date, amount: balance / 100 };
    });
    return { income: income / 100, expenses: expenses / 100, transfers: transfers / 100, opening: initial / 100,
        balance: balance / 100, trend,
        byCategory: [...byCategory.entries()].sort(([a, av], [b, bv]) => bv - av || a.localeCompare(b, 'es'))
            .map(([name, value]) => ({ name, amount: value / 100 })),
    };
}
export type FinanceChartsData = ReturnType<typeof financeCharts>;

export const trendPoints = (trend: FinanceChartsData['trend']) => {
    const min = Math.min(0, ...trend.map(({ amount }) => amount));
    const max = Math.max(0, ...trend.map(({ amount }) => amount));
    return trend.map(({ amount }, index) => ({
        x: trend.length > 1 ? 8 + 284 * index / (trend.length - 1) : 150,
        y: 79 - 70 * (amount - min) / (max - min || 1),
    }));
};

export const financeDateLabel = (date: string) => date.length === 7
    ? date.slice(5) + '/' + date.slice(0, 4) : date.split('-').reverse().join('/');
