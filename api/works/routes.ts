import { ApiError, apiBody, apiFailure, businessSession, firebaseAdmin, type ApiRequest, type ApiResponse } from '../../server/firebaseAdmin.js';
import { buildRouteStops, routeExpense, type WorkRoute } from '../../src/utils/workRoutes.js';
import { readWork } from '../../src/utils/workRecords.js';
import { isCalendarDate, roundMoney } from '../../src/utils/attendance.js';

const key = (value: unknown) => {
    if (typeof value !== 'string' || !/^[\w-]{1,128}$/.test(value)) throw new ApiError('La referencia del recorrido no es válida.', 400);
    return value;
};
const selection = (value: unknown, max: number) => {
    if (!Array.isArray(value) || value.length > max) throw new ApiError('Revisá los elementos del recorrido.', 400);
    return [...new Set(value.map(key))];
};
const measurement = (value: unknown, max: number, whole = false) => {
    if (value == null || value === '') return null;
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > max || (whole && !Number.isInteger(value))) {
        throw new ApiError('Revisá el tiempo y los kilómetros reales.', 400);
    }
    return roundMoney(value);
};

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
    try {
        const admin = firebaseAdmin();
        const { uid } = await businessSession(req, admin);
        const { db } = admin;
        const body = apiBody(req);
        const collection = db.collection('staff').doc(uid).collection('workRoutes');
        if (body.action === 'list') {
            const routes = await collection.orderBy('date', 'desc').get();
            return res.status(200).json({ routes: routes.docs.map((route) => route.data()) });
        }
        if (body.action !== 'save') throw new ApiError('La acción del recorrido no es válida.', 400);
        const id = key(body.id);
        const date = typeof body.date === 'string' ? body.date : '';
        const origin = typeof body.origin === 'string' ? body.origin.trim().slice(0, 220) : '';
        const workIds = selection(body.workIds, 40);
        const movementIds = selection(body.movementIds, 30);
        const actualKm = measurement(body.actualKm, 100_000);
        const actualMinutes = measurement(body.actualMinutes, 100_000, true);
        if (!origin || !isCalendarDate(date) || !workIds.length) throw new ApiError('Elegí fecha, origen y al menos un trabajo.', 400);
        const ref = collection.doc(id);
        const route = await db.runTransaction(async (tx) => {
            const saved = (await tx.get(ref)).data() as WorkRoute | undefined;
            const same = saved && JSON.stringify([saved.date, saved.origin, saved.workIds, saved.movementIds, saved.actualKm, saved.actualMinutes])
                === JSON.stringify([date, origin, workIds, movementIds, actualKm, actualMinutes]);
            if (same) return saved;
            if ((saved?.revision ?? 0) !== body.revision) throw new ApiError('El recorrido cambió. Actualizá y volvé a intentar.', 409);
            const snapshot = await tx.get(db.collection('works').where('userId', '==', uid));
            const stops = buildRouteStops(snapshot.docs.map((row) => readWork(row.id, row.data())), workIds);
            if (stops.reduce((sum, stop) => sum + stop.jobs.length, 0) !== workIds.length) {
                throw new ApiError('Hay trabajos sin ubicación o que ya no están disponibles.', 400);
            }
            const previous = new Set(saved?.movementIds ?? []);
            const linked = new Set(movementIds);
            const docs = await Promise.all([...new Set([...previous, ...linked])]
                .map((value) => tx.get(db.collection('movements').doc(value))));
            for (const entry of docs) {
                const row = entry.data();
                if (linked.has(entry.id) && (!row || row.userId !== uid || !routeExpense(row as Parameters<typeof routeExpense>[0])
                    || row.workId || (row.routeId && row.routeId !== id))) {
                    throw new ApiError('Usá egresos generales de combustible, peajes o estacionamiento sin otro recorrido vinculado.', 409);
                }
            }
            for (const entry of docs) {
                const row = entry.data();
                if (linked.has(entry.id)) tx.update(entry.ref, { routeId: id });
                else if (row?.userId === uid && row.routeId === id) tx.update(entry.ref, { routeId: '' });
            }
            const result: WorkRoute = { id, date, origin, workIds, stops, movementIds, actualKm, actualMinutes, revision: (saved?.revision ?? 0) + 1 };
            tx.set(ref, result);
            return result;
        });
        return res.status(200).json({ route });
    } catch (error) {
        return apiFailure(res, error, 'No pudimos guardar o consultar el recorrido.');
    }
}
