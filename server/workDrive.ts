import { workFilePhases } from '../src/services/works/workFileTypes.js';
import type { Firestore } from 'firebase-admin/firestore';
import { ApiError } from './firebaseAdmin.js';
import { driveScope, driveStorage } from './googleDrive.js';
import { googleAccessToken, googleConfig, type GoogleSettings } from './googleOAuth.js';

export const cleanFolderName = (name: string, fallback: string) => name.trim().replace(/\s+/g, ' ').normalize('NFC') || fallback;
export const workDetails = async (db: Firestore, uid: string, workId: string) => {
    const job = (await db.collection('works').doc(workId).get()).data();
    if (!job || job.userId !== uid) throw new ApiError('El trabajo seleccionado ya no está disponible.', 404);
    const site = job.siteId && job.siteId !== workId ? (await db.collection('works').doc(job.siteId).get()).data() : undefined;
    return { name: cleanFolderName(job.name ?? '', 'Trabajo'), client: cleanFolderName(job.client || (site?.userId === uid ? site.client : '') || '', 'Sin cliente') };
};

export type DriveStorage = ReturnType<typeof driveStorage>;
export const clientFolder = async (drive: DriveStorage, client: string) => {
    const root = await drive.folder('works-root', 'Obras');
    return drive.folder('budget-client/' + client.toLocaleLowerCase('es-AR'), client, root);
};
export const workDriveFolder = async (drive: DriveStorage, workId: string, work: Awaited<ReturnType<typeof workDetails>>,
    section: 'Registro de trabajo' | 'Documentos' | 'Presupuesto e informe', phase?: string) => {
    const client = await clientFolder(drive, work.client);
    const key = 'job/' + workId;
    const job = await drive.folder(key, work.name, client);
    const sections = ['Registro de trabajo', 'Documentos', 'Presupuesto e informe'] as const;
    const folders = await Promise.all(sections.map((name) => drive.folder(key + '/' + name, name, job)));
    const phases = Object.values(workFilePhases);
    const phaseFolders = await Promise.all(phases.map((name) =>
        drive.folder(key + '/Registro de trabajo/' + name, name, folders[0])));
    const index = phase ? phases.findIndex((name) => name === phase) : -1;
    return index >= 0 ? phaseFolders[index] : folders[sections.indexOf(section)];
};
export const connectedDrive = async (db: Firestore, uid: string) => {
    const saved = (await db.collection('driveConnections').doc(uid).get()).data() as (GoogleSettings & { accountId: string }) | undefined;
    if (!saved) throw new ApiError('Conectá Google Drive desde Configuración y volvé a intentar.', 409);
    return driveStorage(db, uid, await googleAccessToken(googleConfig('Drive'), saved, driveScope), saved.accountId);
};
export const storedDriveId = (url: string) => {
    const id = /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/view(?:\?.*)?$/.exec(url)?.[1];
    if (!id) throw new ApiError('El enlace guardado de Google Drive no es válido.', 409);
    return id;
};
