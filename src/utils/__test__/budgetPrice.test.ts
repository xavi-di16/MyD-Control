import { describe, expect, it } from 'vitest';
import { parseBudgetPrice } from '../budgetPrice';

describe('parseBudgetPrice', () => {
    it.each([
        ['$ 1.250.000,75', 1250000.75],
        ['1.250', 1250],
        ['1500,50', 1500.50],
        ['1500.50', 1500.50],
        ['ARS $ 2.000', 2000],
        ['$ 0.00', 0],
    ])('interpreta %s en pesos', (text, expected) => expect(parseBudgetPrice(text)).toBe(expected));

    it.each(['', '$ -100', 'USD 1500', 'Consultar', '100,0000', '1.00.000', '90071992547410'])(
        'rechaza el importe ambiguo o inválido %s', (text) => expect(parseBudgetPrice(text)).toBeUndefined(),
    );
});
