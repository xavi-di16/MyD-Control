import type { Firestore } from 'firebase-admin/firestore';
import type { ArchivedDocument } from '../../src/services/drive/archiveTypes.js';
import { archiveBudget, archiveReport, archiveTechnicalReport } from '../documentArchive.js';
import { ApiError } from '../firebaseAdmin.js';
import { drivePdfUrl, driveScope, driveStorage } from '../googleDrive.js';
import { googleAccessToken, googleConfig, type GoogleSettings } from '../googleOAuth.js';
import { downloadWhatsApp, type Reply, type WhatsAppConfig } from './meta.js';
import type { Plan } from './records.js';

export const saveExternal = async (db: Firestore, config: WhatsAppConfig, uid: string, id: string, plan: Plan): Promise<Reply> => {
    const saved = (await db.collection('driveConnections').doc(uid).get()).data() as (GoogleSettings & { accountId: string }) | undefined;
    if (!saved) throw new ApiError('Conectá Google Drive en MYD Control → Configuración. Después volvé a confirmar acá.', 409);
    const token = await googleAccessToken(googleConfig('Drive'), saved, driveScope);
    const drive = driveStorage(db, uid, token, saved.accountId);
    const body = { ...plan.body, id };
    if (plan.kind === 'budget') return { text: 'Presupuesto guardado en MYD Control y Drive.\n' + (await archiveBudget(db, uid, drive, body)).url };
    if (plan.kind === 'technical') return { text: 'Informe técnico guardado en MYD Control y Drive.\n' + (await archiveTechnicalReport(db, uid, drive, body)).url };
    if (plan.kind === 'company') return { text: 'Cierre guardado en Informes y Cierres y en Drive.\n' + (await archiveReport(db, uid, drive, body)).url };

    const client = String(plan.body.client);
    const workName = String(plan.body.workName);
    if (plan.dependencies?.workId && (await db.collection('works').doc(plan.dependencies.workId).get()).data()?.userId !== uid) {
        throw new ApiError('El trabajo ya no está disponible. Cancelá y elegí otro.', 404);
    }
    const root = await drive.folder('whatsapp-root', 'Archivos de WhatsApp');
    const folder = workName ? await drive.folder('whatsapp-work/' + plan.dependencies?.workId, workName, root) : root;
    const file = await downloadWhatsApp(config, String(plan.body.id));
    const filename = String(plan.body.filename).replace(/\.[a-z0-9]+$/i, '').replace(/[\\/\p{C}]/gu, ' ').trim().slice(0, 160);
    const name = (filename || 'WhatsApp ' + id.slice(0, 8)) + '.' + file.extension;
    const url = drivePdfUrl(await drive.file('whatsapp/' + id, name, folder, file.bytes, file.mime));
    const ref = db.collection('staff').doc(uid).collection('whatsappFiles').doc(id);
    const record: ArchivedDocument = { id, kind: 'upload', name, url, client, workName,
        createdAt: (await ref.get()).data()?.createdAt ?? new Date().toISOString() };
    await ref.set(record);
    return { text: 'Archivo guardado en Documentos → Archivos y en Drive.\n' + url };
};
