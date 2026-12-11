import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export interface ApiRequest {
    method?: string;
    url?: string;
    body?: string | Record<string, unknown>;
    headers: Record<string, string | string[] | undefined>;
}

export interface ApiResponse {
    status(code: number): ApiResponse;
    json(body: object): void;
    setHeader(name: string, value: string): void;
    end(body?: Buffer): void;
}

export class ApiError extends Error {
    readonly status: number;

    constructor(message: string, status: number) {
        super(message);
        this.status = status;
    }
}

export const firebaseAdmin = () => {
    const projectId = process.env.VITE_FIREBASE_PROJECT_ID ?? process.env.FIREBASE_PROJECT_ID;
    const credentials = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
    const emulator = process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST;
    if (!projectId || (!credentials && !emulator)) throw new ApiError('Falta configurar Firebase en el servidor.', 503);
    try {
        const app = getApps().find(({ name }) => name === 'myd-server') ?? initializeApp({
            projectId,
            ...(credentials && { credential: cert(JSON.parse(credentials)) }),
        }, 'myd-server');
        return { auth: getAuth(app), db: getFirestore(app), projectId };
    } catch {
        throw new ApiError('El servidor requiere revisar su configuración de Firebase.', 503);
    }
};

export const verifiedSession = async (req: ApiRequest, { auth }: ReturnType<typeof firebaseAdmin>) => {
    const header = req.headers.authorization;
    if (typeof header !== 'string' || !header.startsWith('Bearer ')) throw new ApiError('Iniciá sesión para continuar.', 401);
    return auth.verifyIdToken(header.slice(7)).catch(() => {
        throw new ApiError('La sesión venció. Volvé a iniciar sesión.', 401);
    });
};

export const businessSession = async (req: ApiRequest, admin: ReturnType<typeof firebaseAdmin>) => {
    const user = await verifiedSession(req, admin);
    if ((await admin.db.collection('employeeProfiles').doc(user.uid).get()).exists) {
        throw new ApiError('Esta función requiere una cuenta administradora.', 403);
    }
    return user;
};

export const apiBody = (req: ApiRequest) => {
    try {
        const body: unknown = typeof req.body === 'string' ? JSON.parse(req.body) : req.body ?? {};
        if (typeof body === 'object' && body !== null && !Array.isArray(body)) return body as Record<string, unknown>;
    } catch {
        // JSON sin formato válido.
    }
    throw new ApiError('El cuerpo de la solicitud no es válido.', 400);
};

export const apiFailure = (res: ApiResponse, error: unknown, message: string) =>
    error instanceof ApiError ? res.status(error.status).json({ error: error.message }) : res.status(502).json({ error: message });
