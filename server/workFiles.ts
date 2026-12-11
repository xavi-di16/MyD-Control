import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { createHash, randomUUID } from 'node:crypto';
import { ApiError } from './firebaseAdmin.js';
import { connectedDrive, workDetails, workDriveFolder } from './workDrive.js';
import { drivePdfUrl } from './googleDrive.js';
import { maxWorkFileBytes, workFilePhases, type FileCategory, type WorkFile } from '../src/services/works/workFileTypes.js';

type Actor = { uid: string; owner: string; employeeId?: string; name: string };
type Entry = WorkFile & { senderId: string; employeeId: string; driveId?: string; client: string; lock?: { token: string; until: number }; hash: string };
const chunkSize = 512 * 1024;
const refCollection = (db: Firestore, owner: string) => db.collection('staff').doc(owner).collection('workFiles');
const clean = (input: unknown) => typeof input === 'string' ? input.trim() : '';
const id = (input: unknown) => {
    if (typeof input !== 'string' || !/^[\w-]{1,128}$/.test(input)) throw new ApiError('La referencia del archivo no es válida.', 400);
    return input;
};
const denied = () => new ApiError('El trabajo o archivo no está disponible para tu cuenta.', 404);
const publicEntry = ({ senderId: _sender, employeeId: _employee, driveId: _drive, client: _client, lock: _lock, hash: _hash, ...entry }: Entry) => entry;

export const fileActor = async (db: Firestore, uid: string, name: string): Promise<Actor> => {
    const profile = (await db.collection('employeeProfiles').doc(uid).get()).data();
    if (!profile) return { uid, owner: uid, name };
    const employee = (await db.collection('employees').doc(profile.employeeId).get()).data();
    if (!employee || employee.userId !== profile.ownerId || employee.active === false) throw denied();
    return { uid, owner: profile.ownerId, employeeId: profile.employeeId, name: employee.name };
};

const taskWork = async (db: Firestore, actor: Actor, taskId: string) => {
    const task = (await db.collection('tasks').doc(taskId).get()).data();
    if (!task?.workId || task.userId !== actor.owner || task.employeeId !== actor.employeeId) throw denied();
    return id(task.workId);
};

export const listWorkFiles = async (db: Firestore, actor: Actor, body: Record<string, unknown>) => {
    const collection = refCollection(db, actor.owner);
    if (actor.employeeId) {
        const [uploads, tasks] = await Promise.all([
            collection.where('senderId', '==', actor.uid).get(),
            db.collection('tasks').where('userId', '==', actor.owner).where('employeeId', '==', actor.employeeId).get(),
        ]);
        const assigned = new Map(tasks.docs.map((doc) => [doc.id, doc.data().workId]));
        return uploads.docs.map((doc) => doc.data() as Entry)
            .filter((entry) => assigned.get(entry.taskId) === entry.workId)
            .sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt)).map((entry) => {
                const { url: _url, ...row } = publicEntry(entry);
                return row;
            });
    }
    if (body.workId) await workDetails(db, actor.owner, id(body.workId));
    const results = await (body.workId ? collection.where('workId', '==', body.workId) : collection).get();
    return results.docs.map((doc) => publicEntry(doc.data() as Entry)).sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
};

const typedContent = (bytes: Buffer) => {
    if (bytes.subarray(0, 5).toString() === '%PDF-') return { mime: 'application/pdf', extension: 'pdf' };
    if (bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return { mime: 'image/png', extension: 'png' };
    if (bytes.subarray(0, 3).toString('hex') === 'ffd8ff') return { mime: 'image/jpeg', extension: 'jpg' };
    if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return { mime: 'image/webp', extension: 'webp' };
    throw new ApiError('Usá un PDF o una imagen JPG, PNG o WebP.', 400);
};

export const submitWorkFile = async (db: Firestore, actor: Actor, body: Record<string, unknown>) => {
    const uploadId = id(body.id);
    const taskId = actor.employeeId ? id(body.taskId) : '';
    const workId = actor.employeeId ? await taskWork(db, actor, taskId) : id(body.workId);
    const work = await workDetails(db, actor.owner, workId);
    const category = clean(body.category) as FileCategory;
    if (category !== 'document' && !Object.hasOwn(workFilePhases, category)) throw new ApiError('Elegí la carpeta del archivo.', 400);
    const encoded = clean(body.bytes);
    if (!encoded || encoded.length > maxWorkFileBytes * 4 / 3 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        throw new ApiError('Elegí un archivo de hasta 3 MB.', 400);
    }
    const bytes = Buffer.from(encoded, 'base64');
    const { mime, extension } = typedContent(bytes);
    if (category !== 'document' && mime === 'application/pdf') throw new ApiError('Los PDF van en Documentos.', 400);
    const name = (clean(body.name).replace(/\.[^.]+$/, '').replace(/[\\/\p{C}]/gu, ' ').trim().slice(0, 120) || 'Archivo') + '.' + extension;
    const digest = createHash('sha256').update(bytes).digest('hex');
    const ref = refCollection(db, actor.owner).doc(uploadId);
    const entry: Entry = { id: uploadId, workId, workName: work.name, client: work.client, senderId: actor.uid, sender: actor.name,
        employeeId: actor.employeeId ?? '', taskId, name, category, mime, uploadedAt: new Date().toISOString(), status: 'pending', hash: digest };
    const saved = await db.runTransaction(async (tx) => {
        const old = (await tx.get(ref)).data() as Entry | undefined;
        if (old) {
            if (old.senderId !== actor.uid || old.workId !== workId || old.taskId !== taskId || old.category !== category || old.hash !== digest) {
                throw new ApiError('La referencia de envío ya está en uso.', 409);
            }
            return old;
        }
        tx.create(ref, entry);
        for (let offset = 0; offset < bytes.length; offset += chunkSize) {
            tx.create(ref.collection('parts').doc(String(offset / chunkSize)), { bytes: bytes.subarray(offset, offset + chunkSize) });
        }
        return entry;
    });
    return publicEntry(saved);
};

const loadEntry = async (db: Firestore, actor: Actor, key: unknown) => {
    const ref = refCollection(db, actor.owner).doc(id(key));
    const entry = (await ref.get()).data() as Entry | undefined;
    if (!entry || (actor.employeeId && (entry.senderId !== actor.uid || await taskWork(db, actor, entry.taskId) !== entry.workId))) throw denied();
    return { ref, entry };
};

const readParts = async (ref: DocumentReference) => {
    const parts = await ref.collection('parts').orderBy('__name__').get();
    return { parts, bytes: Buffer.concat(parts.docs.map((doc) => doc.get('bytes') as Buffer)) };
};

export const viewWorkFile = async (db: Firestore, actor: Actor, key: unknown) => {
    const { ref, entry } = await loadEntry(db, actor, key);
    if (entry.status !== 'archived') {
        const { bytes } = await readParts(ref);
        if (bytes.length) return { bytes, mime: entry.mime };
    }
    const folderRecord = (await ref.get()).data() as Entry | undefined;
    if (!folderRecord?.driveId || folderRecord.status !== 'archived') throw denied();
    const drive = await connectedDrive(db, actor.owner);
    return { bytes: await drive.content(folderRecord.driveId), mime: entry.mime };
};

export const reviewWorkFile = async (db: Firestore, actor: Actor, body: Record<string, unknown>) => {
    if (actor.employeeId) throw new ApiError('La revisión requiere una cuenta administradora.', 403);
    const { ref, entry } = await loadEntry(db, actor, body.id);
    if (body.action === 'reject') {
        const reason = clean(body.reason).slice(0, 500);
        if (!reason) throw new ApiError('Ingresá el motivo del rechazo.', 400);
        await db.runTransaction(async (tx) => {
            if ((await tx.get(ref)).get('status') !== 'pending') throw new ApiError('El archivo ya fue revisado.', 409);
            tx.update(ref, { status: 'rejected', reason });
        });
        return;
    }
    if (entry.status === 'archived') return;
    const token = randomUUID();
    await db.runTransaction(async (tx) => {
        const current = (await tx.get(ref)).data() as Entry | undefined;
        if (current?.status !== 'pending' && current?.status !== 'approved') throw new ApiError('El archivo ya fue revisado.', 409);
        if (current.lock && current.lock.until > Date.now()) throw new ApiError('La subida a Drive ya está en curso.', 409);
        tx.update(ref, { status: 'approved', lock: { token, until: Date.now() + 120_000 } });
    });
    try {
        const [work, drive, data] = await Promise.all([
            workDetails(db, actor.owner, entry.workId), connectedDrive(db, actor.owner), readParts(ref),
        ]);
        if (!data.bytes.length || createHash('sha256').update(data.bytes).digest('hex') !== entry.hash) {
            throw new ApiError('No pudimos verificar el archivo guardado.', 409);
        }
        const folder = await workDriveFolder(drive, entry.workId, work, entry.category === 'document' ? 'Documentos' : 'Registro de trabajo',
            entry.category === 'document' ? undefined : workFilePhases[entry.category]);
        const driveId = await drive.file('work-file/' + entry.id, entry.name, folder, data.bytes, entry.mime);
        await db.runTransaction(async (tx) => {
            if ((await tx.get(ref)).get('lock.token') !== token) throw new ApiError('Otra revisión tomó esta operación.', 409);
            tx.update(ref, { status: 'archived', driveId, url: drivePdfUrl(driveId), lock: null });
            for (const part of data.parts.docs) tx.delete(part.ref);
        });
    } catch (error) {
        await db.runTransaction(async (tx) => {
            if ((await tx.get(ref)).get('lock.token') === token) tx.update(ref, { lock: null });
        });
        throw error;
    }
};
