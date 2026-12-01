import type { Firestore } from 'firebase-admin/firestore';
import type { PrintDraft } from '../src/pages/documents/legacyPrintDocument.js';
import type { ArchivedBudget, ArchivedReport } from '../src/services/drive/archiveTypes.js';
import { parseBudgetPrice } from '../src/utils/budgetPrice.js';
import { summaryPeriodLabel, summaryReportText } from '../src/utils/companySummary.js';
import { groupWorkSites } from '../src/utils/workSites.js';
import { readWork } from '../src/utils/workRecords.js';
import { loadCompanySummary, reportingPeriod } from './companySummary.js';
import { documentPdf } from './documentPdf.js';
import { ApiError } from './firebaseAdmin.js';
import { drivePdfUrl, driveStorage } from './googleDrive.js';
import { nonce } from './googleOAuth.js';

export const budgetCollection = (db: Firestore, uid: string) => db.collection('staff').doc(uid).collection('documentBudgets');
export const reportCollection = (db: Firestore, uid: string) => db.collection('staff').doc(uid).collection('progressReports');

export const validDocumentId = (id: unknown) => {
    if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) throw new ApiError('El documento seleccionado no es válido.', 400);
    return id;
};

const checkedDraft = (value: unknown): PrintDraft => {
    const draft = value as PrintDraft | undefined;
    if (!draft || JSON.stringify(draft).length > 200_000
        || !['number', 'date', 'client', 'detail', 'description', 'notes', 'price', 'deadline', 'payment']
            .every((key) => typeof draft[key as keyof PrintDraft] === 'string')
        || !Array.isArray(draft.sections)
        || draft.sections.some((section) => !section || typeof section.title !== 'string' || typeof section.content !== 'string')) {
        throw new ApiError('Revisá los datos del presupuesto antes de guardarlo.', 400);
    }
    const { number, date, client, detail, description, notes, price, deadline, payment, sections } = draft;
    return { number, date, client, detail, description, notes, price, deadline, payment,
        sections: sections.map(({ title, content }) => ({ title, content })),
    };
};

const withLock = async <T>(db: Firestore, uid: string, key: string, save: () => Promise<T>) => {
    const lock = db.collection('staff').doc(uid).collection('archiveLocks').doc(key);
    const token = nonce();
    await db.runTransaction(async (transaction) => {
        if ((await transaction.get(lock)).data()?.expiresAt > Date.now()) {
            throw new ApiError('Este documento se está guardando. Volvé a intentar en unos segundos.', 409);
        }
        transaction.set(lock, { token, expiresAt: Date.now() + 120_000 });
    });
    try {
        return await save();
    } finally {
        await db.runTransaction(async (transaction) => {
            if ((await transaction.get(lock)).data()?.token === token) transaction.delete(lock);
        });
    }
};

type Storage = ReturnType<typeof driveStorage>;

export const archiveBudget = async (db: Firestore, uid: string, drive: Storage, body: Record<string, unknown>) => {
    const id = validDocumentId(body.workId);
    const draft = checkedDraft(body.draft);
    const price = parseBudgetPrice(draft.price);
    if (price === undefined) throw new ApiError('Ingresá un precio total válido en pesos para guardar el presupuesto vinculado.', 400);
    return withLock(db, uid, 'budget-' + id, async () => {
        const works = await db.collection('works').where('userId', '==', uid).get();
        const group = groupWorkSites(works.docs.map((work) => readWork(work.id, work.data())))
            .find(({ jobs }) => jobs.some((work) => work.id === id));
        const job = group?.jobs.find((work) => work.id === id);
        if (!group || !job) throw new ApiError('El trabajo seleccionado ya no está disponible.', 404);
        const pdf = await documentPdf('budget', draft);
        const siteFolder = await drive.folder('site/' + group.site.id, group.site.name || 'Obra');
        const jobFolder = await drive.folder('job/' + id, job.name || 'Trabajo', siteFolder);
        const name = (job.name || 'Trabajo') + '.pdf';
        const url = drivePdfUrl(await drive.pdf('budget/' + id, name, jobFolder, pdf));
        const record: ArchivedBudget = { workId: id, name, url, updatedAt: new Date().toISOString() };
        const workRef = db.collection('works').doc(id);
        await db.runTransaction(async (transaction) => {
            if ((await transaction.get(workRef)).data()?.userId !== uid) throw new ApiError('El trabajo seleccionado ya no está disponible.', 404);
            transaction.update(workRef, { agreedBudget: price });
            transaction.set(budgetCollection(db, uid).doc(id), { record, draft });
        });
        return record;
    });
};

export const archiveReport = async (db: Firestore, uid: string, drive: Storage, body: Record<string, unknown>) => {
    const id = validDocumentId(body.id);
    const period = reportingPeriod(body.period, true);
    const observations = typeof body.observations === 'string' ? body.observations.slice(0, 10_000) : '';
    const ref = reportCollection(db, uid).doc(id);
    return withLock(db, uid, 'report-' + id, async () => {
        const previous = (await ref.get()).data();
        if (previous) return previous as ArchivedReport;
        const summary = await loadCompanySummary(db, uid, period);
        const number = period.end.replaceAll('-', '') + '-' + id.slice(0, 6).toUpperCase();
        const pdf = await documentPdf('report', {
            number, date: period.end, client: 'M&D Construcciones', detail: summaryPeriodLabel(period),
            description: summaryReportText(summary, observations), sections: [], notes: '', price: '', deadline: '', payment: '',
        }, true);
        const folder = await drive.folder('company-reports', 'Informes y Cierres');
        const name = 'Cierre ' + period.start + ' al ' + period.end + ' - ' + number + '.pdf';
        const url = drivePdfUrl(await drive.pdf('report/' + id, name, folder, pdf));
        const record: ArchivedReport = { id, name, url, period, createdAt: new Date().toISOString(), income: summary.income,
            expenses: summary.expenses, balance: summary.balance, pending: summary.pending.length, completed: summary.completed.length };
        await ref.create(record);
        return record;
    });
};
