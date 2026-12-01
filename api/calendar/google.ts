import type { ApiRequest, ApiResponse } from '../../server/firebaseAdmin.js';

const states = 'calendarOAuth';

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');

    const dependencies = await Promise.all([
        import('../../server/firebaseAdmin.js'),
        import('../../server/googleOAuth.js'),
        import('../../server/googleCalendar.js'),
    ]).catch((error: unknown) => {
        console.error('No se pudo cargar Google Calendar', error);
        const missing = error instanceof Error ? error.message.match(/Cannot find (?:module|package) '([^']+)'/)?.[1] : undefined;
        const component = missing?.split(/[\\/]/).at(-1);
        const diagnostic = error instanceof Error ? [error.name, component].filter(Boolean).join(' · ') : 'Error de inicio';
        res.status(503).json({
            error: 'La función de Google Calendar no pudo iniciar. Revisá el registro del despliegue.',
            diagnostic,
        });
        return null;
    });
    if (!dependencies) return;
    const [
        { apiBody, apiFailure, businessSession, firebaseAdmin },
        { createGoogleConsent, finishGoogleConsent, googleConfig },
        { calendarScope, reconcileCalendar },
    ] = dependencies;

    try {
        const config = googleConfig('Calendar');
        const firebase = firebaseAdmin();
        const { db, projectId } = firebase;

        if (req.method === 'GET') {
            const params = new URL(req.url ?? '/', config.redirectUri).searchParams;
            if (!params.has('state')) return res.status(400).json({ error: 'Falta la autorización de Google Calendar.' });
            const redirect = new URL('/tasks', config.redirectUri);
            try {
                const { uid, settings } = await finishGoogleConsent(db, config, states, params.get('state') ?? '', params.get('code') ?? '');
                await db.collection('calendarConnections').doc(uid).set(settings);
                redirect.searchParams.set('calendar', 'connected');
            } catch {
                redirect.searchParams.set('calendar', 'error');
            }
            res.setHeader('Location', redirect.href);
            return res.status(303).end();
        }
        if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
        const { uid } = await businessSession(req, firebase);
        const { action } = apiBody(req);
        const connection = db.collection('calendarConnections').doc(uid);
        if (action === 'state') return res.status(200).json({ state: (await connection.get()).exists ? 'connected' : 'disconnected' });
        if (action === 'connect') return res.status(200).json({ url: await createGoogleConsent(db, uid, config, states, calendarScope) });
        if (action === 'disconnect') {
            await connection.delete();
            return res.status(200).json({ state: 'disconnected' });
        }
        if (action === 'sync') return res.status(200).json({ state: await reconcileCalendar(db, uid, projectId, config) });
        return res.status(400).json({ error: 'Acción inválida.' });
    } catch (error) {
        return apiFailure(res, error, 'No se pudo acceder a Google Calendar. Revisá la conexión y volvé a intentar.');
    }
}
