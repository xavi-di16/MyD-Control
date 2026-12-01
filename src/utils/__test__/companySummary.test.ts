import { describe, expect, it } from 'vitest';
import { companySummary, summaryReportText } from '../companySummary';

describe('companySummary', () => {
    it('usa sólo Caja MYD y distingue el saldo del período del balance general', () => {
        const movements = [
            { type: 'income', amount: 20.1, account: 'myd', date: '2026-11-15' },
            { type: 'expense', amount: 0.2, account: 'myd', date: '2026-11-17' },
            { type: 'expense', amount: 5, date: '2026-11-02' },
            { type: 'income', amount: 400, account: 'household', date: '2026-11-15' },
            { type: 'expense', amount: 300, account: 'myd', date: '2026-11-15', source: 'payroll', voided: true },
            { type: 'income', amount: 120, account: 'myd', date: '2026-12-01' },
        ];
        const tasks = [
            { title: 'Herrería', status: 'completed', dueDate: '2026-11-18' },
            { title: 'Pintura', status: 'pending', createdAt: '2026-11-22T01:00:00Z' },
            { title: 'Tarea anterior', status: 'pending', dueDate: '2026-11-03' },
        ];
        const summary = companySummary(movements, tasks, { start: '2026-11-10', end: '2026-11-21' });
        expect(summary).toMatchObject({ income: 20.1, expenses: 0.2, net: 19.9, balance: 14.9 });
        expect(summary.completed.map(({ title }) => title)).toEqual(['Herrería']);
        expect(summary.pending.map(({ title }) => title)).toEqual(['Pintura']);
        expect(summaryReportText(summary, 'Trabajo entregado')).toContain('Balance general al cierre $14,9');
    });
});
