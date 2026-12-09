import type { User } from 'firebase/auth';

export type FixedExpense = {
    id: string; kind: 'fixed'; description: string; amount: number; day: number; categoryId: string; subcategoryId: string;
};
export type BudgetLimit = { id: string; kind: 'limit'; month: string; categoryId: string; amount: number };
export type FinanceSetting = FixedExpense | BudgetLimit;

export async function financeAction(user: User, action: string, fields: Record<string, unknown> = {}, signal?: AbortSignal) {
    const response = await fetch('/api/finance/actions', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ ...fields, action }), signal,
    });
    const data = await response.json().catch(() => null) as { settings?: FinanceSetting[]; error?: string } | null;
    if (!response.ok || !data) throw new Error(data?.error || 'No se pudo completar la operación de caja.');
    return data;
}
