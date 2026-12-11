import type { AccountType, Movement, MovementType, PaymentMethod } from '../types/index.js';
import { isCalendarDate } from './attendance.js';
import { businessUnits, movementCategory, validateCategory } from './financeCatalog.js';

export const cents = (value: unknown) => {
    const number = Math.round(Number(value) * 100);
    return Number.isSafeInteger(number) ? number : 0;
};

type CashMovement = { amount?: unknown; financeKind?: string; type?: string };
export const cashCents = (movement: CashMovement) =>
    movement.financeKind === 'purchase' ? 0 : cents(movement.amount) * (movement.type === 'income' ? 1 : -1);

export const isCashActivity = (movement: CashMovement) =>
    movement.financeKind !== 'opening' && movement.financeKind !== 'transfer' && movement.financeKind !== 'owner-draw';

export const isOperatingExpense = (movement: Movement) =>
    movement.type === 'expense' && (!movement.financeKind || movement.financeKind === 'purchase')
    && !movementCategory(movement).financial;

export const remainingPayable = (movement: Pick<Movement, 'amount' | 'settledAmount'>) =>
    Math.max(0, cents(movement.amount) - cents(movement.settledAmount)) / 100;

export function cashPeriod(movements: Movement[]) {
    const totals = { income: 0, expense: 0, opening: 0, operating: 0, financial: 0, general: 0, jobs: 0, balance: 0 };
    const categories = new Map<string, { label: string; subcategory?: string; amount: number }>();
    const financialCategories = new Map<string, { label: string; subcategory?: string; amount: number }>();
    const addCategory = (groups: typeof categories, movement: Movement, value: number) => {
        const { id, label, subcategory } = movementCategory(movement);
        const key = JSON.stringify([id ?? label, subcategory ?? '']);
        groups.set(key, { label, subcategory, amount: (groups.get(key)?.amount ?? 0) + value });
    };
    for (const movement of movements) {
        const cash = cashCents(movement);
        totals.balance += cash;
        if (movement.financeKind === 'opening') {
            totals.opening += cash;
            continue;
        }
        if (isCashActivity(movement)) {
            if (cash > 0) totals.income += cash;
            if (cash < 0) totals.expense -= cash;
        }
        if (isOperatingExpense(movement)) {
            const value = cents(movement.amount);
            totals.operating += value;
            if (movement.workId) totals.jobs += value;
            else totals.general += value;
            addCategory(categories, movement, value);
        } else if (cash < 0 && isCashActivity(movement)) {
            totals.financial -= cash;
            addCategory(financialCategories, movement, -cash);
        }
    }
    const { income, expense, opening, operating, financial, general, jobs, balance } = totals;
    const sorted = (groups: typeof categories) => [...groups.values()].sort((a, b) => b.amount - a.amount)
        .map((item) => ({ ...item, amount: item.amount / 100 }));
    return { income: income / 100, expense: expense / 100, opening: opening / 100, operating: operating / 100,
        financial: financial / 100, general: general / 100, jobs: jobs / 100, balance: balance / 100,
        categories: sorted(categories), financialCategories: sorted(financialCategories),
    };
}


export const financeAmount = (amount: number, date: string) => {
    if (cents(amount) <= 0 || !isCalendarDate(date)) throw new Error('Ingresá un importe y una fecha válidos.');
    return cents(amount) / 100;
};

export const manualMovementFields = (input: {
    account: AccountType; type: MovementType; category: string; categoryId?: string; subcategoryId?: string;
    unitId?: string; workId?: string; description: string; amount: number; date: string;
    paymentMethod?: PaymentMethod; financeKind?: 'purchase'; creditor?: string;
}) => {
    const category = validateCategory(input.account, input.type, input.categoryId, input.subcategoryId);
    const creditor = input.financeKind === 'purchase' ? input.creditor?.trim() || '' : '';
    if (input.financeKind === 'purchase' && (input.type !== 'expense' || !creditor)) {
        throw new Error('Ingresá el nombre de la tarjeta o del proveedor de la compra pendiente.');
    }
    return {
        workId: input.account === 'myd' ? input.workId || '' : '',
        type: input.type,
        account: input.account,
        category: category?.label ?? (input.category.trim() || 'General'),
        categoryId: category?.id ?? '',
        subcategoryId: input.subcategoryId || '',
        unitId: input.account === 'myd' && input.unitId && Object.hasOwn(businessUnits, input.unitId) ? input.unitId : '',
        description: input.description.trim(),
        amount: financeAmount(input.amount, input.date),
        date: input.date,
        paymentMethod: input.paymentMethod ?? '',
        financeKind: input.financeKind ?? '',
        creditor,
    };
};
