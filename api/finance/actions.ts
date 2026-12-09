import { apiBody, apiFailure, businessSession, firebaseAdmin, type ApiRequest, type ApiResponse } from '../../server/firebaseAdmin.js';
import { financeOperation } from '../../server/finance.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
    try {
        const admin = firebaseAdmin();
        const { uid } = await businessSession(req, admin);
        return res.status(200).json(await financeOperation(admin.db, uid, apiBody(req)));
    } catch (error) {
        return apiFailure(res, error, 'No se pudo completar la operación de caja.');
    }
}
