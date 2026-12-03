import { apiBody, apiFailure, businessSession, firebaseAdmin, type ApiRequest, type ApiResponse } from '../../server/firebaseAdmin.js';
import { createLink, disconnect, settingsRef } from '../../server/whatsapp/link.js';
import { whatsappConfig } from '../../server/whatsapp/meta.js';

export default async function handler(req: ApiRequest, res: ApiResponse) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido.' });
    try {
        const { action } = apiBody(req);
        const config = whatsappConfig();
        if (action === 'state' && !config) return res.status(200).json({ configured: false, connected: false });
        const admin = firebaseAdmin();
        const { uid } = await businessSession(req, admin);
        if (action === 'state') {
            const state = (await settingsRef(admin.db, uid).get()).data();
            return res.status(200).json({ configured: !!config, connected: !!state?.key, lastFour: state?.lastFour ?? '' });
        }
        if (action === 'disconnect') {
            await disconnect(admin.db, uid);
            return res.status(200).json({ configured: !!config, connected: false });
        }
        if (action !== 'link') return res.status(400).json({ error: 'Acción no disponible.' });
        if (!config) return res.status(503).json({ error: 'Falta configurar el bot de WhatsApp en el servidor.' });
        const { code, expiresAt } = await createLink(admin.db, uid);
        const command = 'vincular ' + code;
        const url = config.publicNumber ? 'https://wa.me/' + config.publicNumber + '?text=' + encodeURIComponent(command) : '';
        return res.status(200).json({ command, url, expiresAt });
    } catch (error) {
        return apiFailure(res, error, 'No se pudo actualizar WhatsApp. Volvé a intentar.');
    }
}
