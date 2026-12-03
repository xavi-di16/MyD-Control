// @vitest-environment node
import type { Firestore } from 'firebase-admin/firestore';
import { afterEach, expect, it, vi } from 'vitest';
import { driveScope, driveStorage } from '../../../../server/googleDrive.js';
import { requireGoogleScope } from '../../../../server/googleOAuth.js';

afterEach(() => vi.unstubAllGlobals());

it.each([
    ['storageQuotaExceeded', 'está sin espacio'],
    ['ACCESS_TOKEN_SCOPE_INSUFFICIENT', 'requiere autorización'],
    ['appNotAuthorizedToFile', 'denegó el acceso'],
])('explica el rechazo %s al subir el PDF sin incluir el mensaje privado de Google', async (reason, message) => {
    const ref = { get: async () => ({ data: () => ({ id: 'pdf-id' }) }) };
    const db = { collection: () => ({ doc: () => ({ collection: () => ({ doc: () => ref }) }) }) } as unknown as Firestore;
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
        error: { details: [{ reason }], message: 'Datos privados del proveedor' },
    }, { status: 403 })));

    const upload = driveStorage(db, 'test-user', 'test-token', 'drive-account')
        .pdf('report/test', 'Informe.pdf', 'folder-id', Buffer.from('%PDF-'));
    await expect(upload).rejects.toThrow('Google Drive ' + message + ' al subir el PDF (HTTP 403, ' + reason + ').');
    await expect(upload).rejects.not.toThrow('Datos privados del proveedor');
});

it('exige el permiso de Drive cuando Google devuelve los permisos concedidos', () => {
    expect(() => requireGoogleScope('openid email', driveScope)).toThrow('Volvé a autorizar');
    expect(() => requireGoogleScope(driveScope, driveScope)).not.toThrow();
    expect(() => requireGoogleScope(undefined, driveScope)).not.toThrow();
});
