import { createHash, randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { ApiError } from './firebaseAdmin.js';

export interface GoogleConfig {
    clientId: string;
    clientSecret: string;
    redirectUri: string;
    tokenKey: Buffer;
}

export const googleConfig = (kind: 'Calendar' | 'Drive'): GoogleConfig => {
    const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET;
    const redirectUri = kind === 'Calendar' ? process.env.GOOGLE_CALENDAR_REDIRECT_URI : process.env.GOOGLE_DRIVE_REDIRECT_URI;
    const tokenKey = Buffer.from(process.env.GOOGLE_CALENDAR_TOKEN_KEY ?? '', 'base64');
    if (!clientId || !clientSecret || !redirectUri || tokenKey.length !== 32) {
        throw new ApiError('Falta configurar Google ' + kind + ' en el servidor.', 503);
    }
    try {
        const url = new URL(redirectUri);
        if (url.protocol !== 'https:' && url.hostname !== 'localhost') throw new Error('URL inválida');
    } catch {
        throw new ApiError('La URL de autorización de Google ' + kind + ' no es válida.', 503);
    }
    return { clientId, clientSecret, redirectUri, tokenKey };
};

export const sha = (value: string) => createHash('sha256').update(value).digest('hex');
export const nonce = () => randomBytes(32).toString('base64url');

export const googleSettings = (config: GoogleConfig, refreshToken: string) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', config.tokenKey, iv);
    const ciphertext = Buffer.concat([cipher.update(refreshToken, 'utf8'), cipher.final()]);
    return { payload: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
};

export type GoogleSettings = ReturnType<typeof googleSettings>;

export const createGoogleConsent = async (db: Firestore, uid: string, config: GoogleConfig, collection: string, scope: string, returnTo = '') => {
    const state = nonce();
    const verifier = nonce();
    await db.collection(collection).doc(sha(state)).create({
        uid, verifier, returnTo, expiresAt: new Date(Date.now() + 10 * 60_000),
    });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
        client_id: config.clientId, redirect_uri: config.redirectUri,
        response_type: 'code', scope, access_type: 'offline',
        prompt: 'consent select_account', state, code_challenge_method: 'S256',
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    }).toString();
    return url.href;
};

const requestTokens = async (config: GoogleConfig, parameters: Record<string, string>) => {
    const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ client_id: config.clientId, client_secret: config.clientSecret, ...parameters }),
        signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) {
        const result = await response.json().catch(() => ({})) as { error?: string };
        if (result.error === 'invalid_grant') throw new ApiError('El permiso de Google venció o fue revocado. Volvé a conectar tu cuenta.', 409);
        throw new ApiError('Google rechazó la autorización. Revisá la configuración y volvé a conectar tu cuenta.', 502);
    }
    const tokens = await response.json() as { access_token?: string; refresh_token?: string; scope?: string };
    if (!tokens.access_token) throw new ApiError('Google no devolvió un permiso válido.', 502);
    return { access_token: tokens.access_token, refresh_token: tokens.refresh_token, scope: tokens.scope };
};

export class GoogleScopeError extends ApiError {
    constructor() {
        super('Google no concedió el permiso para guardar archivos en Drive. Volvé a autorizar y aceptá ese permiso.', 409);
    }
}

export const requireGoogleScope = (granted: string | undefined, scope: string) => {
    if (typeof granted === 'string' && !granted.split(/\s+/).includes(scope)) throw new GoogleScopeError();
};

export const googleAccessToken = async (config: GoogleConfig, settings: GoogleSettings, requiredScope?: string) => {
    const decipher = createDecipheriv('aes-256-gcm', config.tokenKey, Buffer.from(settings.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(settings.tag, 'base64'));
    const refreshToken = Buffer.concat([decipher.update(Buffer.from(settings.payload, 'base64')), decipher.final()]).toString('utf8');
    const { access_token: accessToken, scope } = await requestTokens(config, { grant_type: 'refresh_token', refresh_token: refreshToken });
    if (requiredScope) requireGoogleScope(scope, requiredScope);
    return accessToken;
};

export const finishGoogleConsent = async (db: Firestore, config: GoogleConfig, collection: string, state: string, code: string) => {
    if (!/^[\w-]{43}$/.test(state) || !code) throw new Error('Autorización inválida.');
    const ref = db.collection(collection).doc(sha(state));
    const pending = await db.runTransaction(async (transaction) => {
        const data = (await transaction.get(ref)).data();
        if (!data || data.expiresAt.toMillis() <= Date.now()) throw new Error('La autorización venció.');
        transaction.delete(ref);
        return { uid: data.uid as string, verifier: data.verifier as string, returnTo: typeof data.returnTo === 'string' ? data.returnTo : '' };
    });
    if ((await db.collection('employeeProfiles').doc(pending.uid).get()).exists) throw new Error('Esta cuenta no administra la empresa.');
    const tokens = await requestTokens(config, {
        grant_type: 'authorization_code', code, redirect_uri: config.redirectUri, code_verifier: pending.verifier,
    });
    if (!tokens.refresh_token) throw new Error('Google no devolvió acceso continuo.');
    return { uid: pending.uid, returnTo: pending.returnTo, accessToken: tokens.access_token, scope: tokens.scope,
        settings: googleSettings(config, tokens.refresh_token) };
};
