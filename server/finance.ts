import type { Firestore } from 'firebase-admin/firestore';
import type { Movement } from '../src/types/index.js';
import { isCalendarDate } from '../src/utils/attendance.js';
import { categoriesFor, paymentLabels, validateCategory } from '../src/utils/financeCatalog.js';
import { cents, financeAmount, manualMovementFields, remainingPayable } from '../src/utils/financeLedger.js';
import { ApiError } from './firebaseAdmin.js';

const invalid = (message: string): never => { throw new ApiError(message, 400); };
const text = (value: unknown, limit = 160) => typeof value === 'string' ? value.trim().slice(0, limit) : '';
const id = (value: unknown) => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value)
    ? value : invalid('La referencia de la operación no es válida.');
const selectedAccount = (value: unknown) => value === 'myd' || value === 'household' ? value : invalid('Elegí la caja de la operación.');
const owned = (data: Record<string, unknown> | undefined, uid: string) => {
    if (data?.userId !== uid) throw new ApiError('El movimiento ya no está disponible.', 404);
    return data as unknown as Movement;
};
const checkedMonth = (value: unknown) => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value)
    ? value : invalid('Elegí un mes válido.');
const validation = <T>(operation: () => T) => {
    try { return operation(); }
    catch (error) { return invalid(error instanceof Error ? error.message : 'Revisá los datos de la operación.'); }
};

export async function financeOperation(db: Firestore, uid: string, input: Record<string, unknown>) {
    const movement = (key: string) => db.collection('movements').doc(key);
    const newMovement = (key: string) => movement('finance_' + uid + '_' + key);
    const settings = db.collection('staff').doc(uid).collection('financeSettings');
    const createdAt = new Date().toISOString();

    switch (input.action) {
        case 'settings': {
            const account = selectedAccount(input.account);
            const rows = await settings.where('account', '==', account).get();
            return { settings: rows.docs.map((ref) => ({ ...ref.data(), id: ref.id })) };
        }
        case 'save-setting': {
            const account = selectedAccount(input.account);
            const { kind } = input;
            const categoryId = id(input.categoryId);
            const amount = cents(input.amount) / 100;
            if (amount <= 0) invalid('Ingresá un importe positivo.');
            if (kind === 'limit') {
                const month = checkedMonth(input.month);
                if (!categoriesFor(account).some((item) => item.id === categoryId)) invalid('Elegí una categoría de esta caja.');
                await settings.doc(account + '_limit_' + month + '_' + categoryId).set({ kind, categoryId, account, amount, month });
            } else if (kind === 'fixed') {
                const key = id(input.id);
                const description = text(input.description);
                const day = Number(input.day);
                const subcategoryId = text(input.subcategoryId);
                if (!description || !Number.isInteger(day) || day < 1 || day > 31) invalid('Ingresá un concepto y un día entre 1 y 31.');
                validation(() => validateCategory(account, 'expense', categoryId, subcategoryId));
                const prefix = account + '_fixed_';
                await settings.doc(key.startsWith(prefix) ? key : prefix + key)
                    .set({ kind, categoryId, account, amount, day, description, subcategoryId });
            } else invalid('Elegí una configuración de caja.');
            return {};
        }
        case 'remove-setting': {
            await settings.doc(id(input.id)).delete();
            return {};
        }
        case 'record-fixed': {
            const key = id(input.id);
            const month = checkedMonth(input.month);
            const setting = (await settings.doc(key).get()).data();
            if (setting?.kind !== 'fixed') throw new ApiError('El gasto fijo ya no está disponible.', 404);
            const account = selectedAccount(setting.account);
            const [year, selectedMonth] = month.split('-').map(Number);
            const last = new Date(Date.UTC(year, selectedMonth, 0)).getUTCDate();
            const date = month + '-' + String(Math.min(setting.day, last)).padStart(2, '0');
            const ref = newMovement('fixed_' + key + '_' + month);
            const fields = validation(() => manualMovementFields({
                account, date, type: 'expense', category: '', categoryId: setting.categoryId, subcategoryId: setting.subcategoryId,
                amount: setting.amount, description: setting.description,
            }));
            const made = await db.runTransaction(async (tx) => {
                if ((await tx.get(ref)).exists) return false;
                tx.create(ref, { ...fields, userId: uid, createdAt });
                return true;
            });
            if (!made) throw new ApiError('Este gasto fijo ya se registró para el mes elegido.', 409);
            return {};
        }
        case 'opening': {
            const account = selectedAccount(input.account);
            const date = text(input.date);
            const amount = Number(input.amount);
            if (!Number.isFinite(amount) || !isCalendarDate(date) || (amount !== 0 && cents(amount) === 0)) {
                invalid('Ingresá un saldo inicial y una fecha válidos.');
            }
            await newMovement('opening_' + account).set({ userId: uid, account, date, amount: Math.abs(cents(amount)) / 100,
                type: amount < 0 ? 'expense' : 'income', category: 'Saldo inicial', description: 'Saldo inicial', financeKind: 'opening', createdAt });
            return {};
        }
        case 'transfer': {
            const key = id(input.id);
            const from = selectedAccount(input.from);
            const date = text(input.date);
            const amount = validation(() => financeAmount(Number(input.amount), date));
            const ownerDraw = input.ownerDraw === true;
            if (ownerDraw && from !== 'myd') invalid('El retiro del titular sale de Caja MYD.');
            const out = newMovement('transfer_' + key + '_out');
            const incoming = newMovement('transfer_' + key + '_in');
            const category = ownerDraw ? 'Retiro del titular' : 'Transferencia entre cajas';
            const common = { userId: uid, date, amount, category, description: text(input.description) || category,
                transferId: key, financeKind: ownerDraw ? 'owner-draw' : 'transfer', createdAt };
            await db.runTransaction(async (tx) => {
                const previous = (await tx.get(out)).data();
                if (previous) {
                    if (previous.userId !== uid || previous.account !== from || previous.date !== date || previous.amount !== amount
                        || previous.description !== common.description || previous.financeKind !== common.financeKind) {
                        throw new ApiError('La referencia de transferencia ya existe con otros datos.', 409);
                    }
                    return;
                }
                tx.create(out, { ...common, account: from, type: 'expense' });
                tx.create(incoming, { ...common, account: from === 'myd' ? 'household' : 'myd', type: 'income' });
            });
            return {};
        }
        case 'settlement': {
            const key = id(input.id);
            const purchaseId = id(input.purchaseId);
            const date = text(input.date);
            const amount = validation(() => financeAmount(Number(input.amount), date));
            const paymentMethod = text(input.paymentMethod);
            if (!Object.hasOwn(paymentLabels, paymentMethod)) invalid('Elegí un medio de pago.');
            const ref = newMovement('settlement_' + key);
            const purchaseRef = movement(purchaseId);
            await db.runTransaction(async (tx) => {
                const [existing, document] = await Promise.all([tx.get(ref), tx.get(purchaseRef)]);
                if (existing.exists) {
                    const previous = owned(existing.data(), uid);
                    if (previous.settlementFor !== purchaseId || previous.date !== date || previous.amount !== amount
                        || previous.paymentMethod !== paymentMethod) {
                        throw new ApiError('La referencia de pago ya existe con otros datos.', 409);
                    }
                    return;
                }
                const purchase = owned(document.data(), uid);
                if (purchase.financeKind !== 'purchase' || date < purchase.date || amount > remainingPayable(purchase)) {
                    invalid('Revisá el saldo pendiente y la fecha de la compra.');
                }
                tx.update(purchaseRef, { settledAmount: (cents(purchase.settledAmount) + cents(amount)) / 100 });
                tx.create(ref, { userId: uid, account: purchase.account, type: 'expense', financeKind: 'settlement',
                    settlementFor: purchaseId, amount, date, paymentMethod, category: 'Pago conciliado',
                    description: text(input.reference) || 'Pago de ' + purchase.description, creditor: purchase.creditor ?? '', createdAt });
            });
            return {};
        }
        case 'remove-movement': {
            const ref = movement(id(input.id));
            await db.runTransaction(async (tx) => {
                const snapshot = await tx.get(ref);
                if (!snapshot.exists) return;
                const saved = owned(snapshot.data(), uid);
                if (saved.source || !saved.financeKind) invalid('Usá la acción del registro de origen.');
                if (saved.financeKind === 'purchase' && cents(saved.settledAmount) > 0) {
                    invalid('Quitá los pagos registrados antes de eliminar la compra.');
                }
                if (saved.financeKind === 'transfer' || saved.financeKind === 'owner-draw') {
                    const peerRef = newMovement('transfer_' + id(saved.transferId) + (saved.type === 'income' ? '_out' : '_in'));
                    const peer = owned((await tx.get(peerRef)).data(), uid);
                    if (peer.transferId !== saved.transferId || peer.type === saved.type) invalid('No encontramos la otra parte de la transferencia.');
                    tx.delete(peerRef);
                }
                if (saved.financeKind === 'settlement') {
                    const purchaseRef = movement(id(saved.settlementFor));
                    const purchase = owned((await tx.get(purchaseRef)).data(), uid);
                    if (purchase.financeKind !== 'purchase' || purchase.account !== saved.account) invalid('La compra ya no está disponible.');
                    tx.update(purchaseRef, { settledAmount: Math.max(0, cents(purchase.settledAmount) - cents(saved.amount)) / 100 });
                }
                tx.delete(ref);
            });
            return {};
        }
        default:
            return invalid('La acción de caja no está disponible.');
    }
}
