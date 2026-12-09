import { describe, expect, it } from 'vitest';
import type { Movement } from '../../types';
import { cashPeriod, manualMovementFields } from '../financeLedger';
import { companySummary } from '../companySummary';
import { categoriesFor, movementCategory } from '../financeCatalog';

const movement = (partial: Partial<Movement>): Movement => ({
    id: 'movement', userId: 'owner', type: 'expense', account: 'myd', category: 'General',
    description: 'Gasto', amount: 100, date: '2026-12-09', createdAt: '', ...partial,
});

describe('Caja y conciliación', () => {
    it('separa saldo, consumo, compra pendiente, pagos y transferencias', () => {
        const rows = [
            movement({ type: 'income', amount: 500, financeKind: 'opening' }),
            movement({ amount: 120, financeKind: 'purchase', categoryId: 'work', subcategoryId: 'materials', workId: 'obra' }),
            movement({ amount: 45, financeKind: 'settlement' }),
            movement({ amount: 18, categoryId: 'admin', subcategoryId: 'office' }),
            movement({ amount: 27, financeKind: 'owner-draw' }),
        ];
        expect(cashPeriod(rows)).toMatchObject({
            opening: 500, income: 0, expense: 90, balance: 410, operating: 138, financial: 72, jobs: 120, general: 18,
        });
        expect(companySummary(rows, [], { start: '2026-12-01', end: '2026-12-31' })).toMatchObject({
            income: 0, expenses: 90, net: -90, balance: 410,
        });
    });

    it('conserva etiquetas históricas y distingue adelantos de jornales', () => {
        expect(movementCategory(movement({ category: 'Hogar / Personal', account: 'household' })).label).toBe('Hogar / Personal');
        expect(movementCategory(movement({ source: 'payroll', description: 'Adelanto · Juana' })).subcategory).toBe('Adelantos al personal');
        expect(movementCategory(movement({ source: 'payroll', description: 'Pago de jornal · Juana' })).subcategory).toBe('Jornales y sueldos');
        expect(categoriesFor('household').map(({ label }) => label)).toContain('Transporte familiar');
    });

    it('valida subcategorías y conserva la imputación solo en MYD', () => {
        const input = { ...movement({ categoryId: 'work', subcategoryId: 'materials', workId: 'a' }), financeKind: undefined };
        expect(manualMovementFields({ ...input, unitId: 'construction' })).toMatchObject({ workId: 'a', unitId: 'construction' });
        expect(() => manualMovementFields({ ...input, subcategoryId: 'fuel' })).toThrow();
        expect(manualMovementFields({ ...input, account: 'household', categoryId: 'family-transport', subcategoryId: '' }).workId).toBe('');
    });
});
