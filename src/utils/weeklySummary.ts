import type { Movement, PayrollRecord, WeeklyJournal, Work } from '../types/index.js';
import { journalLabor, summarizeJournal } from './attendance.js';
import { cents } from './financeLedger.js';
import { financeCharts } from './financeCharts.js';
import { companySummary, type ReportingPeriod, type SummaryTask } from './companySummary.js';

export const weeklySummary = (
    movements: Movement[], tasks: SummaryTask[], works: Work[], journals: WeeklyJournal[], legacy: PayrollRecord[], period: ReportingPeriod,
) => {
    const business = movements.filter(({ account }) => account === 'myd');
    const chart = financeCharts(business, period);
    const cleared = new Map<string, number>();
    const paid = new Map<string, number>();
    const now = business.filter((row) => row.date <= period.end);
    for (const row of now) {
        if (row.source === 'work-payment' && row.type === 'income' && row.workId) {
            paid.set(row.workId, (paid.get(row.workId) ?? 0) + cents(row.amount));
        }
        if (row.financeKind === 'settlement' && row.settlementFor) {
            cleared.set(row.settlementFor, (cleared.get(row.settlementFor) ?? 0) + cents(row.amount));
        }
    }
    const workRows = works.filter((work) => !work.startDate || work.startDate <= period.end).map((work) => {
        const budget = cents(work.agreedBudget);
        const collected = cents(work.legacyCollectedAmount ?? work.collectedAmount) + (paid.get(work.id) ?? 0);
        return { id: work.id, name: work.name, client: work.client, budget: budget / 100, collected: collected / 100,
            pending: Math.max(0, budget - collected) / 100 };
    }).sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id));
    const employeeRows = new Map<string, { id: string; name: string; owner: boolean; days: number; labor: number; pending: number }>();
    const employee = (id: string, name: string, owner: boolean) => {
        const total = employeeRows.get(id) ?? { id, name, owner, days: 0, labor: 0, pending: 0 };
        employeeRows.set(id, total);
        return total;
    };
    const throughEnd = journals.filter((journal) => journal.weekStart <= period.end).map((journal) => ({
        ...journal, days: Object.fromEntries(Object.entries(journal.days).filter(([date]) => date <= period.end)),
        entries: journal.entries.filter(({ date }) => date <= period.end),
    }));
    for (const day of journalLabor(throughEnd).filter(({ date }) => date >= period.start)) {
        const total = employee(day.employeeId, day.employeeName, day.isOwner);
        total.days += day.days;
        total.labor += cents(day.amount);
    }
    for (const journal of throughEnd) {
        const { pendingBalance } = summarizeJournal(journal);
        if (!journal.isOwner && pendingBalance > 0) employee(journal.employeeId, journal.employeeName, false).pending += cents(pendingBalance);
    }
    for (const row of legacy.filter((item) => item.weekEnd <= period.end && !item.isOwner)) {
        const pending = Math.max(0, cents(row.totalLiquidated) - cents(row.paidAmount));
        if (pending > 0) employee(row.employeeId, row.employeeName, false).pending += pending;
    }
    const employees = [...employeeRows.values()].sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id))
        .map((row) => ({ ...row, labor: row.labor / 100, pending: row.pending / 100 }));
    const suppliers = now.filter((row) => row.financeKind === 'purchase').map((row) => ({
        id: row.id, name: row.creditor || row.description, description: row.description,
        pending: Math.max(0, cents(row.amount) - (cleared.get(row.id) ?? 0)) / 100,
    })).filter(({ pending }) => pending > 0).sort((a, b) => a.name.localeCompare(b.name, 'es') || a.id.localeCompare(b.id));

    const summary = companySummary(business, tasks, period);
    return { ...summary, chart, works: workRows, employees, suppliers,
        receivable: workRows.reduce((sum, row) => sum + cents(row.pending), 0) / 100,
        payrollPayable: employees.reduce((sum, row) => sum + cents(row.pending), 0) / 100,
        purchasePayable: suppliers.reduce((sum, row) => sum + cents(row.pending), 0) / 100,
    };
};
export type WeeklySummary = ReturnType<typeof weeklySummary>;
