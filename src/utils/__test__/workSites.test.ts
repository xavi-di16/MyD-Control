import { describe, expect, it } from 'vitest';
import type { Work } from '../../types';
import { defaultMapCenter } from '../coordinates';
import { groupWorkSites } from '../workSites';

const fixture = (id: string, changes: Partial<Work> = {}): Work => ({
    id, name: id, client: '', description: '', userId: 'owner',
    address: 'Av. Colón 1850', locality: 'Córdoba, Córdoba, Argentina',
    latitude: -31.40, longitude: -64.19, startDate: '2026-11-30',
    agreedBudget: 1000, collectedAmount: 200, estimatedCosts: 100,
    status: 'completed', createdAt: id, ...changes,
});

describe('Obras agrupadas por ubicación', () => {
    it('conserva cada trabajo y suma sus propios importes', () => {
        const a = fixture('a');
        const b = fixture('b', { address: 'Avenida Colon 1850', locality: 'Córdoba, Córdoba', agreedBudget: 800, status: 'active' });
        const [group] = groupWorkSites([b, a]);
        expect(group.site.id).toBe('a');
        expect(group.jobs.map((work) => work.id)).toEqual(['a', 'b']);
        expect(group.totals).toEqual({ agreedBudget: 1800, collectedAmount: 400, estimatedCosts: 200 });
        expect(group.status).toBe('active');
    });

    it('evita juntar calles sin altura, distintas provincias o pines genéricos', () => {
        const inputs = [
            fixture('a', { address: 'Colón' }), fixture('b', { address: 'Colón' }),
            fixture('c', { locality: 'San Martín, Mendoza' }), fixture('d', { locality: 'San Martín, Buenos Aires' }),
            fixture('e', { locality: '', latitude: defaultMapCenter[0], longitude: defaultMapCenter[1] }),
            fixture('f', { locality: '', latitude: defaultMapCenter[0], longitude: defaultMapCenter[1] }),
            fixture('g', { address: '25 de Mayo' }), fixture('h', { address: '25 de Mayo' }),
            fixture('i', { address: 'Calle 12' }), fixture('j', { address: 'Calle 12' }),
        ];
        expect(groupWorkSites(inputs)).toHaveLength(inputs.length);
    });

    it('usa la ubicación de la ficha elegida al agrupar trabajos explícitamente', () => {
        const child = fixture('a', { siteId: 'b', address: 'Sin datos', locality: '' });
        const parent = fixture('b', { siteId: 'b' });
        expect(groupWorkSites([child, parent])[0]).toMatchObject({ site: { id: 'b' }, jobs: [child, parent] });
    });
});
