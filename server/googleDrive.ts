import type { Firestore } from 'firebase-admin/firestore';
import { ApiError } from './firebaseAdmin.js';
import { nonce, sha } from './googleOAuth.js';

export const driveScope = 'https://www.googleapis.com/auth/drive.file';
const api = 'https://www.googleapis.com/drive/v3';
const uploadApi = 'https://www.googleapis.com/upload/drive/v3';
const folderMimeType = 'application/vnd.google-apps.folder';

function driveRequest(token: string, url: string, options?: RequestInit) {
    return fetch(url, {
        ...options, headers: { authorization: 'Bearer ' + token, ...options?.headers },
        signal: AbortSignal.timeout(12000),
    });
}

async function requireDriveSuccess(result: Response) {
    if (result.ok) return;
    if ([401, 403].includes(result.status)) {
        const response = await result.json().catch(() => ({})) as { error?: { errors?: { reason?: string }[] } };
        if (response.error?.errors?.some(({ reason }) => reason === 'accessNotConfigured')) {
            throw new ApiError('Habilitá Google Drive API en el proyecto de Google Cloud.', 502);
        }
        throw new ApiError('Google Drive rechazó el acceso. Revisá la conexión y los permisos del archivo.', 409);
    }
    throw new ApiError('Google Drive no pudo guardar el documento. Volvé a intentar.', 502);
}

export const driveAccount = async (token: string) => {
    const response = await driveRequest(token, api + '/about?fields=user(permissionId,emailAddress)');
    await requireDriveSuccess(response);
    const { user } = await response.json() as { user?: { permissionId?: string; emailAddress?: string } };
    if (!user?.permissionId) throw new ApiError('No pudimos identificar la cuenta de Google Drive.', 502);
    return { accountId: user.permissionId, accountEmail: user.emailAddress ?? '' };
};

export const driveStorage = (db: Firestore, uid: string, token: string, accountId: string) => {
    const reservedId = async (key: string, obsoleteId?: string): Promise<string> => {
        const ref = db.collection('staff').doc(uid).collection('driveFileIds').doc(sha(accountId + '/' + key));
        const current = (await ref.get()).data()?.id;
        if (typeof current === 'string' && current !== obsoleteId) return current;
        const result = await driveRequest(token, api + '/files/generateIds?count=1&space=drive');
        await requireDriveSuccess(result);
        const { ids } = await result.json() as { ids?: string[] };
        const id = ids?.[0];
        if (!id) throw new ApiError('Google Drive no pudo reservar el archivo.', 502);
        return db.runTransaction(async (transaction) => {
            const saved = (await transaction.get(ref)).data()?.id;
            if (typeof saved === 'string' && saved !== obsoleteId) return saved;
            transaction.set(ref, { id });
            return id;
        });
    };

    const put = async (key: string, metadata: Record<string, unknown>, pdf?: Buffer, obsoleteId?: string): Promise<string> => {
        const id = await reservedId(key, obsoleteId);
        const base = (pdf ? uploadApi : api) + '/files';
        const params = new URLSearchParams({ fields: 'id', ...(pdf && { uploadType: 'multipart' }) });
        const request = (method: 'POST' | 'PATCH', suffix: string, data: Record<string, unknown>) => {
            const url = base + suffix + '?' + params;
            if (!pdf) return driveRequest(token, url, {
                method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
            });
            const boundary = 'myd_' + nonce();
            const body = Buffer.concat([
                Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(data)),
                Buffer.from('\r\n--' + boundary + '\r\nContent-Type: application/pdf\r\n\r\n'), pdf,
                Buffer.from('\r\n--' + boundary + '--\r\n'),
            ]);
            return driveRequest(token, url, {
                method, headers: { 'content-type': 'multipart/related; boundary=' + boundary }, body: new Uint8Array(body),
            });
        };
        const created = await request('POST', '', { id, ...metadata });
        if ([404, 409].includes(created.status)) {
            const suffix = '/' + encodeURIComponent(id);
            const destination = Array.isArray(metadata.parents) ? metadata.parents[0] : undefined;
            if (typeof destination === 'string') {
                const info = await driveRequest(token, api + '/files' + suffix + '?fields=parents');
                if (!obsoleteId && info.status === 404) return put(key, metadata, pdf, id);
                await requireDriveSuccess(info);
                const { parents } = await info.json() as { parents?: string[] };
                if (!parents?.includes(destination)) {
                    params.set('addParents', destination);
                    if (parents?.length) params.set('removeParents', parents.join(','));
                }
            }
            const updated = await request('PATCH', suffix, { name: metadata.name, trashed: false });
            if (!obsoleteId && updated.status === 404) return put(key, metadata, pdf, id);
            await requireDriveSuccess(updated);
        } else {
            await requireDriveSuccess(created);
        }
        return id;
    };
    return {
        folder: (key: string, name: string, parent?: string) => put(key, {
            name, mimeType: folderMimeType, ...(parent && { parents: [parent] }),
        }),
        pdf: (key: string, name: string, parent: string, pdf: Buffer) => put(key, {
            name, mimeType: 'application/pdf', parents: [parent],
        }, pdf),
    };
};

export const drivePdfUrl = (id: string) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
