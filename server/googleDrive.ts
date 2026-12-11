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

async function requireDriveSuccess(result: Response, operation: string) {
    if (result.ok) return;
    const response = await result.json().catch(() => null) as {
        error?: { errors?: { reason?: string }[]; details?: { reason?: string }[] };
    } | null;
    const reasons = [...(response?.error?.errors ?? []), ...(response?.error?.details ?? [])]
        .flatMap(({ reason }) => typeof reason === 'string' && /^[\w]{1,64}$/.test(reason) ? [reason] : []);
    const hasReason = (...codes: string[]) => reasons.some((reason) => codes.includes(reason));
    const detail = 'al ' + operation + ' (HTTP ' + result.status + (reasons.length ? ', ' + reasons.join(', ') : '') + ').';

    if (hasReason('storageQuotaExceeded')) {
        throw new ApiError('Google Drive está sin espacio ' + detail + ' Liberá espacio en la cuenta conectada y reintentá.', 409);
    }
    if (hasReason('accessNotConfigured', 'SERVICE_DISABLED')) {
        throw new ApiError('Google Drive API no está habilitada para el cliente OAuth ' + detail, 502);
    }
    if (result.status === 401 || hasReason('insufficientPermissions', 'ACCESS_TOKEN_SCOPE_INSUFFICIENT')) {
        throw new ApiError('Google Drive requiere autorización ' + detail + ' Tocá «Volver a autorizar» y aceptá el permiso de Drive.', 409);
    }
    if (hasReason('domainPolicy', 'ORG_RESTRICTION_VIOLATION')) {
        throw new ApiError('La organización de Google bloqueó el acceso a Drive ' + detail + ' Consultá al administrador de esa cuenta.', 409);
    }
    if (result.status === 429 || hasReason('rateLimitExceeded', 'userRateLimitExceeded')) {
        throw new ApiError('Google Drive aplicó un límite temporal ' + detail + ' Esperá unos segundos y reintentá.', 429);
    }
    if (result.status === 403) {
        throw new ApiError('Google Drive denegó el acceso ' + detail, 409);
    }
    throw new ApiError('Google Drive encontró un error ' + detail + ' Volvé a intentar.', 502);
}

export const driveAccount = async (token: string) => {
    const response = await driveRequest(token, api + '/about?fields=user(permissionId,emailAddress)');
    await requireDriveSuccess(response, 'consultar la cuenta');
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
        await requireDriveSuccess(result, 'reservar un ID para el archivo');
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

    const put = async (key: string, metadata: Record<string, unknown>, file?: Buffer, obsoleteId?: string): Promise<string> => {
        const id = await reservedId(key, obsoleteId);
        const label = metadata.mimeType === 'application/pdf' ? 'el PDF' : 'el archivo';
        const base = (file ? uploadApi : api) + '/files';
        const params = new URLSearchParams({ fields: 'id', ...(file && { uploadType: 'multipart' }) });
        const request = (method: 'POST' | 'PATCH', suffix: string, data: Record<string, unknown>) => {
            const url = base + suffix + '?' + params;
            if (!file) return driveRequest(token, url, {
                method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
            });
            const boundary = 'myd_' + nonce();
            const body = Buffer.concat([
                Buffer.from('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(data)),
                Buffer.from('\r\n--' + boundary + '\r\nContent-Type: ' + metadata.mimeType + '\r\n\r\n'), file,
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
                if (!obsoleteId && info.status === 404) return put(key, metadata, file, id);
                await requireDriveSuccess(info, file ? 'consultar el destino de ' + label : 'consultar la ubicación de la carpeta');
                const { parents } = await info.json() as { parents?: string[] };
                if (!parents?.includes(destination)) {
                    params.set('addParents', destination);
                    if (parents?.length) params.set('removeParents', parents.join(','));
                }
            }
            const updated = await request('PATCH', suffix, { name: metadata.name, trashed: false });
            if (!obsoleteId && updated.status === 404) return put(key, metadata, file, id);
            await requireDriveSuccess(updated, file ? 'actualizar ' + label : 'actualizar la carpeta');
        } else {
            await requireDriveSuccess(created, file ? 'subir ' + label : 'crear la carpeta');
        }
        return id;
    };
    const move = async (id: string, destination: string) => {
        const url = api + '/files/' + encodeURIComponent(id);
        const info = await driveRequest(token, url + '?fields=parents');
        await requireDriveSuccess(info, 'consultar la ubicación del archivo');
        const { parents = [] } = await info.json() as { parents?: string[] };
        if (parents.includes(destination)) return;
        const query = new URLSearchParams({ addParents: destination });
        if (parents.length) query.set('removeParents', parents.join(','));
        const result = await driveRequest(token, url + '?' + query, {
            method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{}',
        });
        await requireDriveSuccess(result, 'mover el archivo');
    };
    return {
        move,
        content: async (id: string) => {
            const result = await driveRequest(token, api + '/files/' + encodeURIComponent(id) + '?alt=media');
            await requireDriveSuccess(result, 'abrir el archivo');
            return Buffer.from(await result.arrayBuffer());
        },
        folder: (key: string, name: string, parent?: string) => put(key, {
            name, mimeType: folderMimeType, ...(parent && { parents: [parent] }),
        }),
        file: (key: string, name: string, parent: string, content: Buffer, mimeType: string) => put(key, { name, mimeType, parents: [parent] }, content),
        pdf: (key: string, name: string, parent: string, pdf: Buffer) => put(key, {
            name, mimeType: 'application/pdf', parents: [parent],
        }, pdf),
    };
};

export const drivePdfUrl = (id: string) => 'https://drive.google.com/file/d/' + encodeURIComponent(id) + '/view';
