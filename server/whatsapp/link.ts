import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { randomBytes } from 'node:crypto';
import { sha } from '../googleOAuth.js';

export const numberRef = (db: Firestore, from: string) => db.collection('whatsappNumbers').doc(sha(from));
export const settingsRef = (db: Firestore, uid: string) => db.collection('whatsappConnections').doc(uid);
const codeRef = (db: Firestore, code: string) => db.collection('whatsappLinkCodes').doc(sha(code));
export const draftRef = (db: Firestore, numberKey: string) => db.collection('whatsappDrafts').doc(numberKey);

export const createLink = async (db: Firestore, uid: string) => {
    const code = randomBytes(16).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60_000);
    await db.runTransaction(async (tx) => {
        const ref = settingsRef(db, uid);
        const pending = (await tx.get(ref)).data()?.pending;
        if (typeof pending === 'string') tx.delete(db.collection('whatsappLinkCodes').doc(pending));
        const request = codeRef(db, code);
        tx.create(request, { uid, expiresAt });
        tx.set(ref, { pending: request.id }, { merge: true });
    });
    return { code, expiresAt: expiresAt.toISOString() };
};

export const disconnect = (db: Firestore, uid: string) => db.runTransaction(async (tx) => {
    const ref = settingsRef(db, uid);
    const state = (await tx.get(ref)).data();
    if (typeof state?.key === 'string') {
        tx.delete(db.collection('whatsappNumbers').doc(state.key));
        tx.delete(draftRef(db, state.key));
    }
    if (typeof state?.pending === 'string') tx.delete(db.collection('whatsappLinkCodes').doc(state.pending));
    tx.delete(ref);
});

export const pairNumber = async (db: Firestore, tx: Transaction, from: string, code: string) => {
    const request = codeRef(db, code);
    const data = (await tx.get(request)).data();
    if (!data || data.expiresAt.toMillis() <= Date.now()) return 'El código venció o ya se usó. Generá otro en MYD Control → Configuración → WhatsApp.';
    const target = numberRef(db, from);
    const settings = settingsRef(db, data.uid);
    const [current, owner, employee] = await Promise.all([
        tx.get(target), tx.get(settings), tx.get(db.collection('employeeProfiles').doc(data.uid)),
    ]);
    if (employee.exists || owner.data()?.pending !== request.id) return 'Este código ya no está disponible.';
    if (current.data()?.uid && current.data()?.uid !== data.uid) {
        return 'Este número ya está vinculado. Desvinculalo desde la cuenta de MYD Control que lo usa.';
    }
    const previous = owner.data()?.key;
    if (typeof previous === 'string' && previous !== target.id) {
        tx.delete(db.collection('whatsappNumbers').doc(previous));
        tx.delete(draftRef(db, previous));
    }
    tx.delete(request);
    tx.delete(draftRef(db, target.id));
    tx.set(settings, { key: target.id, lastFour: from.slice(-4), connectedAt: new Date().toISOString() });
    tx.set(target, { uid: data.uid });
    return 'WhatsApp vinculado a tu cuenta de MYD Control.';
};
