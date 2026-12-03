import type { Firestore } from 'firebase-admin/firestore';
import type { PrintDraft } from '../src/pages/documents/legacyPrintDocument.js';
import type { ArchivedBudget, ArchivedDocument, ArchivedReport } from '../src/services/drive/archiveTypes.js';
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
const technicalReportCollection = (db: Firestore, uid: string) => db.collection('staff').doc(uid).collection('technicalReports');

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

const workDetails = async (db: Firestore, uid: string, workId: string) => {
    const works = await db.collection('works').where('userId', '==', uid).get();
    const group = groupWorkSites(works.docs.map((work) => readWork(work.id, work.data())))
        .find(({ jobs }) => jobs.some((work) => work.id === workId));
    const job = group?.jobs.find((work) => work.id === workId);
    if (!group || !job) throw new ApiError('El trabajo seleccionado ya no está disponible.', 404);
    return { name: group.site.name.trim() || job.name.trim() || 'Obra', client: job.client.trim() || group.site.client.trim() };
};

const clientName = (draft: PrintDraft, workClient = '') =>
    (draft.client.trim() || workClient || 'Sin cliente').replace(/\s+/g, ' ').normalize('NFC');

const clientFolder = async (drive: Storage, client: string) => {
    const root = await drive.folder('works-root', 'Obras');
    return drive.folder('budget-client/' + client.toLocaleLowerCase('es-AR'), client, root);
};

export const archiveBudget = async (db: Firestore, uid: string, drive: Storage, body: Record<string, unknown>) => {
    const workId = body.workId ? validDocumentId(body.workId) : '';
    const id = workId || 'standalone-' + validDocumentId(body.id);
    const draft = checkedDraft(body.draft);
    const standaloneName = typeof body.workName === 'string' ? body.workName.trim().slice(0, 200) : '';
    if (!workId && !standaloneName) throw new ApiError('Ingresá el nombre de la obra para guardar el presupuesto.', 400);
    const price = parseBudgetPrice(draft.price);
    if (workId && price === undefined) throw new ApiError('Ingresá un precio total válido en pesos para guardar el presupuesto vinculado.', 400);
    return withLock(db, uid, 'budget-' + id, async () => {
        const work = workId ? await workDetails(db, uid, workId) : undefined;
        const client = clientName(draft, work?.client);
        const workName = work?.name || standaloneName;
        const pdf = await documentPdf('budget', draft);
        const folder = await clientFolder(drive, client);
        const name = workName + '.pdf';
        const url = drivePdfUrl(await drive.pdf('budget/' + id, name, folder, pdf));
        const ref = budgetCollection(db, uid).doc(id);
        const updatedAt = new Date().toISOString();
        return db.runTransaction(async (transaction) => {
            const previous = (await transaction.get(ref)).data()?.record as ArchivedBudget | undefined;
            if (workId && price !== undefined) {
                const workRef = db.collection('works').doc(workId);
                if ((await transaction.get(workRef)).data()?.userId !== uid) throw new ApiError('El trabajo seleccionado ya no está disponible.', 404);
                transaction.update(workRef, { agreedBudget: price });
            }
            const record: ArchivedBudget = { workId, name, url, updatedAt, client, workName,
                createdAt: previous?.createdAt ?? previous?.updatedAt ?? updatedAt };
            transaction.set(ref, { record, draft });
            return record;
        });
    });
};

export const archiveTechnicalReport = async (db: Firestore, uid: string, drive: Storage, body: Record<string, unknown>) => {
    const id = validDocumentId(body.id);
    const workId = body.workId ? validDocumentId(body.workId) : '';
    const draft = checkedDraft(body.draft);
    const ref = technicalReportCollection(db, uid).doc(id);
    return withLock(db, uid, 'technical-' + id, async () => {
        const previous = (await ref.get()).data() as ArchivedDocument | undefined;
        const work = workId ? await workDetails(db, uid, workId) : undefined;
        const client = clientName(draft, work?.client);
        const pdf = await documentPdf('report', draft);
        const folder = work ? await clientFolder(drive, client) : await drive.folder('technical-reports', 'Informes técnicos');
        const name = 'Informe técnico - ' + (work?.name || draft.number.trim() || draft.client.trim() || 'MYD') + '.pdf';
        const url = drivePdfUrl(await drive.pdf('technical/' + id, name, folder, pdf));
        const record: ArchivedDocument = {
            id, kind: 'technical', name, url, client, workName: work?.name ?? '', number: draft.number,
            createdAt: previous?.createdAt ?? new Date().toISOString(),
        };
        await ref.set(record);
        return record;
    });
};

export const listArchivedDocuments = async (db: Firestore, uid: string) => {
    const [budgets, technical, company, files] = await Promise.all([
        budgetCollection(db, uid).get(), technicalReportCollection(db, uid).get(), reportCollection(db, uid).get(),
        db.collection('staff').doc(uid).collection('whatsappFiles').get(),
    ]);
    return [
        ...budgets.docs.map((entry): ArchivedDocument => {
            const { record, draft } = entry.data() as { record: ArchivedBudget; draft?: PrintDraft };
            return {
                id: entry.id, kind: 'budget', url: record.url, name: record.name,
                createdAt: record.createdAt ?? record.updatedAt, client: record.client ?? draft?.client ?? '',
                workName: record.workName ?? '', number: draft?.number,
            };
        }),
        ...technical.docs.map((entry) => entry.data() as ArchivedDocument),
        ...files.docs.map((entry) => entry.data() as ArchivedDocument),
        ...company.docs.map((entry): ArchivedDocument => {
            const report = entry.data() as ArchivedReport;
            return { id: entry.id, kind: 'company', name: report.name, url: report.url, createdAt: report.createdAt,
                client: 'M&D Construcciones', workName: '' };
        }),
    ].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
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
