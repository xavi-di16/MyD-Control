import type { ReportingPeriod } from '../../utils/companySummary.ts';

export interface ArchivedBudget {
    workId: string;
    name: string;
    url: string;
    updatedAt: string;
}

export interface ArchivedReport {
    id: string;
    name: string;
    url: string;
    period: ReportingPeriod;
    createdAt: string;
    income: number;
    expenses: number;
    balance: number;
    pending: number;
    completed: number;
}
