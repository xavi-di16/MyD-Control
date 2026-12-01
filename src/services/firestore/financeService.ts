// src/services/firestore/financeService.ts
import {
    collection,
    addDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    doc,
    query,
    where,
    onSnapshot,
    Timestamp,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';
import type { Movement, MovementType, AccountType, BudgetItem } from '../../types';
import { isCalendarDate, roundMoney } from '../../utils/attendance';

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
            const today = new Date().toISOString().slice(0, 10);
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
    paymentMethod: NonNullable<Movement['paymentMethod']>;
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

const movementFields = (input: Omit<CreateMovementInput, 'userId' | 'employeeId'>) => ({
    workId: input.workId || '',
    type: input.type,
    account: input.account,
    category: input.category.trim() || 'General',
    description: input.description.trim(),
    amount: Math.round((Number(input.amount) || 0) * 100) / 100,
    date: input.date,
});

export const createMovement = async (input: CreateMovementInput): Promise<string> => {
    const docRef = await addDoc(collection(db, MOVEMENTS_COLLECTION), {
        ...movementFields(input),
        userId: input.userId,
        employeeId: input.employeeId || '',
        createdAt: new Date().toISOString(),
    });
    return docRef.id;
};

export const updateMovement = (id: string, input: Omit<CreateMovementInput, 'userId' | 'employeeId'>) =>
    updateDoc(doc(db, MOVEMENTS_COLLECTION, id), movementFields(input));

export const deleteMovement = async (movementId: string): Promise<void> => {
    await deleteDoc(doc(db, MOVEMENTS_COLLECTION, movementId));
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
