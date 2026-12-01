import type { Firestore } from 'firebase-admin/firestore';
import { companySummary, reportingDate, type ReportingPeriod, type SummaryTask } from '../src/utils/companySummary.ts';
import { ApiError } from './firebaseAdmin.ts';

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
