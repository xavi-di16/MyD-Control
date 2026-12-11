import type { ReportingPeriod } from '../../utils/companySummary.ts';

export interface ArchivedBudget {
    workId: string;
    name: string;
    url: string;
    updatedAt: string;
    createdAt?: string;
    client?: string;
    workName?: string;
}

export interface ArchivedDocument {
    id: string;
    kind: 'budget' | 'technical' | 'company' | 'upload';
    name: string;
    url: string;
    createdAt: string;
    client: string;
    workName: string;
    number?: string;
    workId?: string;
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
