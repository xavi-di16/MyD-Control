import type { ApiRequest, ApiResponse } from '../../server/firebaseAdmin.js';
import type { GoogleSettings } from '../../server/googleOAuth.js';

const states = 'driveOAuth';

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');

    const dependencies = await Promise.all([
        import('../../server/firebaseAdmin.js'),
        import('../../server/documentArchive.js'),
        import('../../server/googleDrive.js'),
        import('../../server/googleOAuth.js'),
    ]).catch((error: unknown) => {
        console.error('No se pudo cargar Google Drive', error);
        return null;
    });
    if (!dependencies) return res.status(503).json({ error: 'La función de Google Drive no pudo iniciar. Revisá el registro del despliegue.' });
    const [
        { ApiError, apiBody, apiFailure, businessSession, firebaseAdmin },
        { archiveBudget, archiveReport, archiveTechnicalReport, budgetCollection, listArchivedDocuments, reportCollection, validDocumentId, workDocuments, organizeWorkDocuments },
        { driveAccount, driveScope, driveStorage },
        { createGoogleConsent, finishGoogleConsent, googleAccessToken, googleConfig, GoogleScopeError, requireGoogleScope },
    ] = dependencies;

    try {
        const firebase = firebaseAdmin();
        const { db } = firebase;
        if (req.method === 'GET') {
            const config = googleConfig('Drive');
            const params = new URL(req.url ?? '/', config.redirectUri).searchParams;
            if (!params.has('state')) return res.status(400).json({ error: 'Falta la autorización de Google Drive.' });
            let redirect = new URL('/settings', config.redirectUri);
            try {
                const { uid, accessToken, settings, returnTo, scope } = await finishGoogleConsent(db, config, states, params.get('state') ?? '', params.get('code') ?? '');
                redirect = new URL(returnTo || '/settings', config.redirectUri);
                requireGoogleScope(scope, driveScope);
                const account = await driveAccount(accessToken);
                await db.collection('driveConnections').doc(uid).set({ ...settings, ...account });
                redirect.searchParams.set('drive', 'connected');
            } catch (error) {
                redirect.searchParams.set('drive', error instanceof GoogleScopeError ? 'permission' : 'error');
            }
            res.setHeader('Location', redirect.href);
            return res.status(303).end();
        }
        if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });

        const { uid } = await businessSession(req, firebase);
        const body = apiBody(req);
        const { action } = body;
        if (action === 'budget') {
            const snapshot = await budgetCollection(db, uid).doc(validDocumentId(body.workId)).get();
            return res.status(200).json({ document: snapshot.data() ?? null });
        }
        if (action === 'budgets') {
            const snapshot = await budgetCollection(db, uid).get();
            return res.status(200).json({ budgets: snapshot.docs.map((entry) => entry.data().record) });
        }
        if (action === 'weekly-summary') {
            const { loadWeeklySummary, reportingPeriod } = await import('../../server/companySummary.js');
            return res.status(200).json(await loadWeeklySummary(db, uid, reportingPeriod(body.period, true)));
        }
        if (action === 'history') {
            const snapshot = await reportCollection(db, uid).orderBy('createdAt', 'desc').get();
            return res.status(200).json({ history: snapshot.docs.map((report) => report.data()) });
        }

        if (action === 'work-documents') return res.status(200).json(await workDocuments(db, uid, validDocumentId(body.workId)));
        if (action === 'library') return res.status(200).json({ documents: await listArchivedDocuments(db, uid) });

        const config = googleConfig('Drive');
        const connection = db.collection('driveConnections').doc(uid);
        if (action === 'connect') {
            const path = typeof body.returnTo === 'string' ? body.returnTo : '';
            const returnTo = /^\/(?:settings|documents(?:\/(?:budget|report|technical-report)(?:\?work=[\w-]{1,128})?)?|reports(?:\/document)?)$/.test(path) ? path : '/settings';
            const url = await createGoogleConsent(db, uid, config, states, driveScope, returnTo);
            return res.status(200).json({ url });
        }
        if (action === 'disconnect') {
            await connection.delete();
            return res.status(200).json({ connected: false });
        }
        const saved = (await connection.get()).data() as (GoogleSettings & { accountId: string; accountEmail: string }) | undefined;
        if (action === 'state') return res.status(200).json({ connected: !!saved, accountEmail: saved?.accountEmail ?? '' });
        if (action !== 'save-budget' && action !== 'save-report' && action !== 'save-technical-report' && action !== 'organize-work-documents') return res.status(400).json({ error: 'Acción inválida.' });
        if (!saved) throw new ApiError('Conectá Google Drive para guardar el PDF.', 409);
        const token = await googleAccessToken(config, saved, driveScope);
        const drive = driveStorage(db, uid, token, saved.accountId);
        if (action === 'organize-work-documents') return res.status(200).json(await organizeWorkDocuments(
            db, uid, validDocumentId(body.workId), drive, body.reportId ? validDocumentId(body.reportId) : undefined));
        if (action === 'save-budget') return res.status(200).json({ budget: await archiveBudget(db, uid, drive, body) });
        if (action === 'save-technical-report') return res.status(200).json({ technicalReport: await archiveTechnicalReport(db, uid, drive, body) });
        return res.status(200).json({ report: await archiveReport(db, uid, drive, body) });
    } catch (error) {
        return apiFailure(res, error, 'No se pudo completar el guardado o la consulta de documentos. Volvé a intentar.');
    }
}
