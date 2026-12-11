import { cashCents, isCashActivity } from './financeLedger.js';

export interface ReportingPeriod {
    start: string;
    end: string;
}

export interface SummaryTask {
    title: string;
    status: string;
    priority?: string;
    dueDate?: string;
    createdAt?: string;
}

interface SummaryMovement {
    account?: string;
    type?: string;
    amount?: unknown;
    date?: string;
    voided?: boolean;
    source?: string;
    financeKind?: string;
}

const argentinaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
export const reportingDate = (date = new Date()) => argentinaDate.format(date);

const createdDay = (timestamp?: string) => {
    if (!timestamp || timestamp.length === 10) return timestamp;
    const date = new Date(timestamp);
    return Number.isNaN(date.valueOf()) ? undefined : reportingDate(date);
};

export const companySummary = (movements: SummaryMovement[], tasks: SummaryTask[], period: ReportingPeriod) => {
    let income = 0;
    let expenses = 0;
    let balance = 0;
    for (const movement of movements) {
        const date = movement.date ?? '';
        if (!date || date > period.end || movement.account === 'household'
            || (movement.source === 'payroll' && movement.voided)
            || (movement.type && !['income', 'expense'].includes(movement.type))) continue;
        const value = cashCents(movement);
        balance += value;
        if (date < period.start || !isCashActivity(movement)) continue;
        if (value > 0) income += value;
        if (value < 0) expenses -= value;
    }
    const withinPeriod = (date?: string) => !!date && date >= period.start && date <= period.end;
    const periodTasks = period.start
        ? tasks.filter((task) => withinPeriod(createdDay(task.createdAt)) || withinPeriod(task.dueDate))
        : tasks;
    return {
        period,
        income: income / 100,
        expenses: expenses / 100,
        net: (income - expenses) / 100,
        balance: balance / 100,
        pending: periodTasks.filter(({ status }) => status !== 'completed'),
        completed: periodTasks.filter(({ status }) => status === 'completed'),
    };
};

export type CompanySummary = ReturnType<typeof companySummary>;

const displayDate = (date: string) => date.split('-').reverse().join('/');
const currency = (amount: number) => '$' + amount.toLocaleString('es-AR', { maximumFractionDigits: 2 });
export const summaryPeriodLabel = ({ start, end }: ReportingPeriod) =>
    start ? displayDate(start) + ' al ' + displayDate(end) : 'Hasta el ' + displayDate(end);

export const financialRows = (summary: CompanySummary) => [
    ['Ingresos', currency(summary.income)],
    ['Gastos MYD', currency(summary.expenses)],
    ['Saldo del período', currency(summary.net)],
    ['Balance general al cierre', currency(summary.balance)],
] as const;

export const summaryReportText = (summary: CompanySummary, observations = '') => {
    const list = (title: string, tasks: SummaryTask[]) => [
        title + ' (' + tasks.length + ')',
        ...tasks.map((task) => '• ' + task.title + (task.dueDate ? ' · Vence ' + displayDate(task.dueDate) : '')),
    ].join('\n');
    return [
        'AVANCES Y CIERRE DE LA EMPRESA',
        'Período ' + summaryPeriodLabel(summary.period),
        ['RESUMEN FINANCIERO · CAJA MYD', ...financialRows(summary).map(([label, value]) => label + ' ' + value)].join('\n'),
        list('TAREAS PENDIENTES', summary.pending),
        list('TAREAS COMPLETADAS', summary.completed),
        observations.trim() ? 'OBSERVACIONES\n' + observations.trim() : '',
    ].filter(Boolean).join('\n\n');
};
