import type { Work, WorkStatus } from '../types/index.ts';
import { mapPosition } from './coordinates.ts';

export const readWork = (id: string, data: Record<string, unknown>): Work => {
    const text = (value: unknown) => typeof value === 'string' ? value : '';
    const status = text(data.status) as WorkStatus;
    const position = mapPosition(data.latitude, data.longitude);
    const collected = Number(data.collectedAmount) || 0;
    return {
        id, userId: text(data.userId), name: text(data.name), client: text(data.client),
        description: text(data.description), address: text(data.address), locality: text(data.locality),
        siteId: text(data.siteId) || undefined, locationApproximate: data.locationApproximate === true,
        latitude: position?.[0] ?? null, longitude: position?.[1] ?? null,
        agreedBudget: Number(data.agreedBudget) || 0, estimatedCosts: Number(data.estimatedCosts) || 0,
        collectedAmount: collected, legacyCollectedAmount: collected,
        status: ['planned', 'active', 'paused', 'completed'].includes(status) ? status : 'active',
        startDate: text(data.startDate) || new Date().toISOString().slice(0, 10),
        estimatedEndDate: text(data.estimatedEndDate) || undefined,
        createdAt: text(data.createdAt) || new Date().toISOString(),
    };
};
