import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { ApiError } from '../firebaseAdmin.js';
import { reconcileCalendar } from '../googleCalendar.js';
import { googleConfig, nonce, sha } from '../googleOAuth.js';
import { draftRef, numberRef, pairNumber } from './link.js';
import { chooseOperation, guide, normalized, welcome, type Operation } from './menu.js';
import { sendWhatsApp, type ChatMessage, type Reply, type WhatsAppConfig } from './meta.js';
import { applyPin, prepare, prepareUpload, references, saveRecord, type Plan } from './records.js';

const linkHelp = 'Para cargar datos, abrí MYD Control → Configuración → WhatsApp y tocá «Vincular mi número».';
const draftLifetime = 24 * 60 * 60_000;
type Draft = { uid: string; id: string; operation: Operation; input?: string; media?: ChatMessage['media'];
    plan?: Plan; preview?: string; lease?: { token: string; until: number }; expiresAt?: { toMillis(): number } };
type Action = { uid: string; draft: Draft & { plan: Plan }; token: string };
type Result = { reply?: Reply; action?: Action; syncUid?: string; recipientUid?: string };

const replyText = (text: string): Result => ({ reply: { text } });
const confirmation = (draft: Draft, text: string): Result => ({ reply: { text, confirmation: draft.id } });
const saveDraft = (tx: Transaction, ref: ReturnType<typeof draftRef>, draft: Draft) =>
    tx.set(ref, { ...draft, expiresAt: new Date(Date.now() + draftLifetime) });

const advance = async (db: Firestore, tx: Transaction, message: ChatMessage, key: string, uid?: string): Promise<Result> => {
    const { from, text } = message;
    const code = /^vincular\s+([a-f0-9]{32})$/i.exec(text)?.[1];
    if (code) {
        const response = await pairNumber(db, tx, from, code.toLowerCase());
        return replyText(response + (response.startsWith('WhatsApp vinculado') ? '\n\n' + welcome() : ''));
    }
    const number = numberRef(db, from);
    if (!uid || (await tx.get(db.collection('employeeProfiles').doc(uid))).exists) return replyText(linkHelp);
    const ref = draftRef(db, number.id);
    const saved = (await tx.get(ref)).data() as Draft | undefined;
    const current = saved?.uid === uid && (saved.expiresAt?.toMillis() ?? 0) > Date.now() ? saved : undefined;
    const input = normalized(text);
    const [command, ...rest] = text.split(/\s+/);
    const shortcut = chooseOperation(command);
    const selected = chooseOperation(text);
    const refs = references(db, tx, uid);
    const button = /^(confirmar|cancelar)_(\w+)$/i.exec(text);
    if (button && button[2] !== current?.id) return replyText('Esa confirmación venció. Usá la del último resumen o escribí «menú».');
    const request = button ? button[1].toLowerCase() : input;
    if (current?.lease && current.lease.until > Date.now()) return replyText('El archivo todavía se está guardando. En unos segundos te avisamos acá.');
    if (['cancelar', 'salir', 'menu', 'hola', 'ayuda', 'inicio'].includes(request)) {
        if (saved) tx.delete(ref);
        return replyText(request === 'cancelar' || request === 'salir' ? 'Carga cancelada. Escribí «menú» para empezar otra.' : welcome());
    }
    if (input === 'obras' || input === 'empleados') return replyText(await refs.list(input));
    if (request === 'confirmar') {
        if (!current?.plan) return replyText('Primero completá los datos hasta ver el resumen. Escribí «menú» para ver las opciones.');
        if (['budget', 'technical', 'company', 'upload'].includes(current.plan.kind)) {
            const token = nonce();
            saveDraft(tx, ref, { ...current, lease: { token, until: Date.now() + 125_000 } });
            return { action: { uid, draft: { ...current, plan: current.plan }, token } };
        }
        try {
            await saveRecord(db, tx, uid, current.id, current.plan);
        } catch (error) {
            if (!(error instanceof ApiError)) throw error;
            return replyText(error.message + '\nPodés cargar los datos de nuevo o escribir «cancelar».');
        }
        tx.delete(ref);
        return {
            ...replyText('Guardado en MYD Control. Escribí «menú» para cargar otra cosa.'),
            ...(current.plan.collection === 'tasks' && typeof current.plan.body.dueDate === 'string' && current.plan.body.dueDate !== '' && { syncUid: uid }),
        };
    }
    if (message.media) {
        saveDraft(tx, ref, { uid, id: key, operation: 'archivo', media: message.media });
        return replyText('¿A qué trabajo corresponde el archivo? Escribí su nombre o «general». Podés consultar «obras».');
    }
    if (message.location && current?.operation === 'obra' && current.input) {
        const prepared = applyPin(await prepare('obra', current.input, refs, current.id), message.location);
        const next = { ...current, id: key, ...prepared };
        saveDraft(tx, ref, next);
        return confirmation(next, prepared.preview);
    }
    if (selected) {
        saveDraft(tx, ref, { uid, id: key, operation: selected });
        return replyText(guide(selected));
    }
    const quick = shortcut && rest.length > 0 && !/^\d/.test(command);
    const draft: Draft | undefined = quick && shortcut ? { uid, id: key, operation: shortcut } : current;
    if (!draft) return replyText(welcome());
    if (!text) return replyText(draft.operation === 'obra' ? 'Enviá una ubicación fija desde el menú 📎 → Ubicación, o escribí los datos de la obra.' : guide(draft.operation));
    const value = quick ? rest.join(' ') : text;
    try {
        if (draft.operation === 'archivo' && !draft.media) return replyText(guide('archivo'));
        const prepared = draft.media ? await prepareUpload(draft.media, value, refs)
            : await prepare(draft.operation, value, refs, draft.id);
        if (draft.operation === 'obra') {
            saveDraft(tx, ref, { uid, id: key, operation: 'obra', input: value });
            return replyText('📍 Ahora enviá la ubicación exacta de la obra con 📎 → Ubicación. Podés buscar la dirección o marcar el punto desde WhatsApp.');
        }
        const next = { ...draft, id: key, ...prepared };
        saveDraft(tx, ref, next);
        return confirmation(next, prepared.preview);
    } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        if (quick) saveDraft(tx, ref, draft);
        return replyText(error.message);
    }
};

export const handleWhatsApp = async (db: Firestore, config: WhatsAppConfig, message: ChatMessage, projectId: string) => {
    const key = sha(message.id);
    const ref = db.collection('whatsappReceipts').doc(key);
    const expiresAt = new Date(Date.now() + 8 * 24 * 60 * 60_000);
    const number = numberRef(db, message.from);
    const result = await db.runTransaction(async (tx): Promise<Result> => {
        const receipt = (await tx.get(ref)).data();
        if (receipt?.sent) return {};
        const now = Date.now();
        if (receipt?.until > now) throw new ApiError('La solicitud anterior sigue en proceso.', 503);
        if (receipt?.reply) {
            tx.update(ref, { until: now + 80_000 });
            return { reply: receipt.reply as Reply, syncUid: receipt.syncUid, recipientUid: receipt.recipientUid };
        }
        if (receipt?.action) {
            const action = receipt.action as Action;
            const conversation = draftRef(db, number.id);
            const [link, current] = await Promise.all([tx.get(number), tx.get(conversation)]);
            if (link.data()?.uid !== action.uid || current.data()?.id !== action.draft.id) {
                tx.set(ref, { sent: true, expiresAt });
                return {};
            }
            action.token = nonce();
            const until = now + 125_000;
            tx.update(conversation, { lease: { token: action.token, until } });
            tx.update(ref, { action, until });
            return { action };
        }
        const uid: string | undefined = (await tx.get(number)).data()?.uid;
        const outcome = await advance(db, tx, message, key, uid);
        if (outcome.reply) tx.set(ref, {
            reply: outcome.reply, expiresAt, until: now + 80_000,
            ...(uid && { recipientUid: uid }), ...(outcome.syncUid && { syncUid: outcome.syncUid }),
        });
        if (outcome.action) tx.set(ref, { action: outcome.action, until: now + 125_000, expiresAt });
        return { ...outcome, recipientUid: uid };
    });
    let { reply } = result;
    if (result.action) {
        const { uid, draft, token } = result.action;
        const pendingRef = draftRef(db, number.id);
        let done = false;
        try {
            const { saveExternal } = await import('./external.js');
            reply = await saveExternal(db, config, uid, draft.id, draft.plan);
            done = true;
        } catch (error) {
            reply = { text: (error instanceof ApiError ? error.message : 'No se pudo guardar en Google Drive. Volvé a confirmar para reintentar.') };
        }
        const response = reply;
        const stillLinked = await db.runTransaction(async (tx) => {
            const pending = (await tx.get(pendingRef)).data() as Draft | undefined;
            if (pending?.lease?.token !== token) {
                tx.set(ref, { sent: true, expiresAt });
                return false;
            }
            if (done) tx.delete(pendingRef);
            else {
                const { lease: _lease, expiresAt: _expiresAt, ...retry } = pending;
                saveDraft(tx, pendingRef, retry);
            }
            tx.set(ref, { reply: response, expiresAt, recipientUid: uid, until: Date.now() + 20_000 });
            return true;
        });
        if (!stillLinked) return;
    }
    if (!reply) return;
    const recipientUid = result.action?.uid ?? result.recipientUid;
    if (recipientUid && (await number.get()).data()?.uid !== recipientUid) {
        await ref.set({ sent: true, expiresAt });
        return;
    }
    try {
        if (result.syncUid && (await db.collection('calendarConnections').doc(result.syncUid).get()).exists) {
            try {
                const status = await reconcileCalendar(db, result.syncUid, projectId, googleConfig('Calendar'));
                if (status === 'busy') reply.text += '\nCalendar está sincronizando. Revisá la tarea en Configuración.';
            } catch {
                reply.text += '\nSi querés el aviso de Calendar, revisá la conexión en Configuración.';
            }
        }
        await sendWhatsApp(config, message.from, reply);
    } catch (error) {
        await ref.update({ until: 0 });
        throw error;
    }
    await ref.set({ sent: true, expiresAt });
};
