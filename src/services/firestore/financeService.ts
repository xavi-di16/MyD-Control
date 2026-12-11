// src/services/firestore/financeService.ts
import {
    collection,
    addDoc,
    setDoc,
    doc,
    query,
    where,
    onSnapshot,
    Timestamp,
    runTransaction,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';
import type { Movement, MovementType, AccountType, BudgetItem, PaymentMethod } from '../../types';
import { routeExpense } from '../../utils/workRoutes';
import { cents, manualMovementFields } from '../../utils/financeLedger';
import { isCalendarDate, roundMoney, todayInArgentina } from '../../utils/attendance';

const MOVEMENTS_COLLECTION = 'movements';
const BUDGETS_COLLECTION = 'budgets';

export interface CreateMovementInput {
    userId: string;
    workId?: string;
    employeeId?: string;
    type: MovementType;
    account: AccountType;
    category: string;
    description: string;
    categoryId?: string;
    subcategoryId?: string;
    unitId?: string;
    paymentMethod?: PaymentMethod;
    financeKind?: 'purchase';
    creditor?: string;
    amount: number;
    date: string;
}

export const subscribeToMovements = (
    userId: string,
    onData: (movements: Movement[]) => void,
    onError: (error: Error) => void,
    options?: { account?: AccountType; workPayments?: boolean }
): Unsubscribe => {
    const q = query(collection(db, MOVEMENTS_COLLECTION), where('userId', '==', userId),
        ...(options?.workPayments ? [where('source', '==', 'work-payment')] : []),
        ...(options?.account === 'household' ? [where('account', '==', 'household')] : []));

    return onSnapshot(
        q,
        (snapshot) => {
            const today = todayInArgentina();
            const items = snapshot.docs.flatMap((docSnap): Movement[] => {
                const data = docSnap.data();
                if (data.source === 'payroll' && data.voided === true) return [];
                const account: AccountType = data.account === 'household' ? 'household' : 'myd';
                if (options?.account && account !== options.account) return [];
                const date = typeof data.date === 'string' && data.date ? data.date : today;
                const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate().toISOString()
                    : typeof data.createdAt === 'string' && data.createdAt ? data.createdAt : date + 'T00:00:00.000Z';
                return [{
                    id: docSnap.id,
                    userId: data.userId,
                    workId: data.workId || undefined,
                    employeeId: data.employeeId || undefined,
                    type: (data.type as MovementType) || 'expense',
                    account,
                    category: data.category || 'General',
                    description: data.description || '',
                    amount: Number(data.amount) || 0,
                    date,
                    createdAt,
                    source: data.source === 'payroll' || data.source === 'work-payment' ? data.source : undefined,
                    paymentMethod: data.paymentMethod || undefined,
                    paymentScope: data.paymentScope || undefined,
                    categoryId: data.categoryId || undefined,
                    subcategoryId: data.subcategoryId || undefined,
                    unitId: data.unitId || undefined,
                    financeKind: data.financeKind || undefined,
                    transferId: data.transferId || undefined,
                    settlementFor: data.settlementFor || undefined,
                    settledAmount: data.settledAmount || undefined,
                    creditor: data.creditor || undefined,
                    routeId: data.routeId || undefined,
                }];
            });
            items.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
            onData(items);
        },
        onError
    );
};

export const workPaymentMethods = { transfer: 'Transferencia', cash: 'Efectivo', other: 'Otro' } as const;

export interface WorkPaymentInput {
    id: string;
    userId: string;
    workId: string;
    paymentScope: NonNullable<Movement['paymentScope']>;
    paymentMethod: keyof typeof workPaymentMethods;
    amount: number;
    date: string;
    reference: string;
    createdAt: string;
}

export const prepareWorkPayment = (input: WorkPaymentInput) => {
    const amount = roundMoney(input.amount);
    if (!Number.isFinite(amount) || amount <= 0 || !isCalendarDate(input.date)) {
        throw new Error('Ingresá un importe y una fecha válidos.');
    }
    return {
        ref: doc(db, MOVEMENTS_COLLECTION, 'work_payment_' + input.id),
        data: {
            userId: input.userId,
            workId: input.workId,
            paymentScope: input.paymentScope,
            paymentMethod: input.paymentMethod,
            type: 'income',
            account: 'myd',
            category: 'Cobranza Obra',
            source: 'work-payment',
            description: input.reference.trim(),
            amount,
            date: input.date,
            createdAt: input.createdAt,
        },
    };
};

export const saveWorkPayment = (input: WorkPaymentInput) => {
    const { ref, data } = prepareWorkPayment(input);
    return setDoc(ref, data, { merge: true });
};

const movementRef = (id: string) => doc(db, MOVEMENTS_COLLECTION, id);
export const createMovement = async (input: CreateMovementInput): Promise<string> => {
    const docRef = await addDoc(collection(db, MOVEMENTS_COLLECTION), {
        ...manualMovementFields(input),
        userId: input.userId,
        employeeId: input.employeeId || '',
        createdAt: new Date().toISOString(),
    });
    return docRef.id;
};

export const updateMovement = async (id: string, input: Omit<CreateMovementInput, 'userId' | 'employeeId'>) => {
    const ref = movementRef(id);
    const fields = manualMovementFields(input);
    await runTransaction(db, async (tx) => {
        const saved = (await tx.get(ref)).data();
        if (!saved) throw new Error('El movimiento ya no está disponible.');
        if (saved.routeId && (fields.workId || !routeExpense({ ...fields, financeKind: input.financeKind }))) {
            throw new Error('Desvinculá el egreso del recorrido antes de cambiar su imputación.');
        }
        if (['transfer', 'owner-draw', 'settlement', 'opening'].includes(saved.financeKind)) throw new Error('Usá la acción del movimiento vinculado.');
        if (saved.financeKind === 'purchase' && Number(saved.settledAmount) > 0
            && (fields.account !== saved.account || fields.financeKind !== 'purchase'
                || cents(fields.amount) < cents(saved.settledAmount) || fields.date !== saved.date)) {
            throw new Error('Quitá los pagos registrados antes de cambiar la caja, fecha o importe conciliado.');
        }
        tx.update(ref, fields);
    });
};

export const deleteMovement = async (movementId: string): Promise<void> => {
    const ref = movementRef(movementId);
    await runTransaction(db, async (tx) => {
        if ((await tx.get(ref)).data()?.routeId) throw new Error('Desvinculá el egreso del recorrido antes de eliminarlo.');
        tx.delete(ref);
    });
};

export const subscribeToBudgets = (
    userId: string,
    onData: (items: BudgetItem[]) => void,
    onError: (error: Error) => void
): Unsubscribe => {
    const q = query(collection(db, BUDGETS_COLLECTION), where('userId', '==', userId));

    return onSnapshot(
        q,
        (snapshot) => {
            const items: BudgetItem[] = snapshot.docs.map((docSnap) => {
                const data = docSnap.data();
                return {
                    id: docSnap.id,
                    userId: data.userId,
                    workId: data.workId,
                    type: (data.type as 'material' | 'labor' | 'other') || 'material',
                    description: data.description || '',
                    quantity: Number(data.quantity) || 1,
                    unitEstimatedCost: Number(data.unitEstimatedCost) || 0,
                    unitActualCost: Number(data.unitActualCost) || 0,
                    createdAt: data.createdAt || new Date().toISOString(),
                };
            });
            items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            onData(items);
        },
        onError
    );
};
