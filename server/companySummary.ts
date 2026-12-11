import type { Movement, PayrollRecord, WeeklyJournal } from '../src/types/index.js';
import { readWork } from '../src/utils/workRecords.js';
import { weeklySummary } from '../src/utils/weeklySummary.js';
import { sha } from './googleOAuth.js';

import type { Firestore } from 'firebase-admin/firestore';
import { companySummary, reportingDate, type ReportingPeriod, type SummaryTask } from '../src/utils/companySummary.js';
import { ApiError } from './firebaseAdmin.js';

const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date)
    && new Date(date + 'T00:00:00Z').toJSON()?.slice(0, 10) === date;
export const reportingPeriod = (value: unknown, required = false): ReportingPeriod => {
    if (!required && value === undefined) return { start: '', end: reportingDate() };
    const { start, end } = (value ?? {}) as Partial<ReportingPeriod>;
    if (typeof start !== 'string' || typeof end !== 'string' || !validDate(start) || !validDate(end) || start > end) {
        throw new ApiError('Elegí un período válido para el cierre.', 400);
    }
    return { start, end };
};

export const loadCompanySummary = async (db: Firestore, uid: string, period: ReportingPeriod) => {
    const [tasks, movements] = await Promise.all([
        db.collection('tasks').where('userId', '==', uid).get(),
        db.collection('movements').where('userId', '==', uid).get(),
    ]);
    return companySummary(movements.docs.map((doc) => doc.data()), tasks.docs.flatMap((doc) => {
        const data = doc.data();
        if (typeof data.title !== 'string') return [];
        const task: SummaryTask = {
            title: data.title,
            status: data.status === 'completed' ? 'completed' : 'pending',
            priority: typeof data.priority === 'string' ? data.priority : 'medium',
            dueDate: validDate(typeof data.dueDate === 'string' ? data.dueDate : '') ? data.dueDate : undefined,
            createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined,
        };
        return [task];
    }), period);
};

export const loadWeeklySummary = async (db: Firestore, uid: string, period: ReportingPeriod) => {
    const company = (collection: string) => db.collection(collection).where('userId', '==', uid);
    const [movements, works, journals, legacy, tasks] = await db.runTransaction((tx) => Promise.all([
        tx.get(company('movements')), tx.get(company('works')), tx.get(db.collection('staff').doc(uid).collection('weeklyJournals')),
        tx.get(company('payrolls')), tx.get(company('tasks')),
    ]), { readOnly: true });
    const summary = weeklySummary(movements.docs.flatMap((row) => {
        const data = row.data();
        if (data.voided || (data.type && data.type !== 'income' && data.type !== 'expense')) return [];
        const movement = { ...data, id: row.id, account: data.account === 'household' ? 'household' : 'myd',
            type: data.type ?? 'expense', category: data.category || 'General', description: data.description || '' } as Movement;
        return [movement];
    }), tasks.docs.flatMap((row) => {
        const data = row.data();
        if (typeof data.title !== 'string') return [];
        return [{ title: data.title, status: data.status, priority: data.priority, dueDate: data.dueDate,
            createdAt: typeof data.createdAt === 'string' ? data.createdAt : undefined }];
    }), works.docs.map((row) => {
        const data = row.data();
        return { ...readWork(row.id, data), startDate: typeof data.startDate === 'string' ? data.startDate : '' };
    }),
    journals.docs.map((row) => row.data() as WeeklyJournal),
    legacy.docs.map((row) => row.data() as PayrollRecord), period);
    return { summary, digest: sha(JSON.stringify(summary)) };
};
