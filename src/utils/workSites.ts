import type { Work } from '../types/index.js';
import { defaultMapCenter } from './coordinates.js';

export const normalizeLocation = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const streetKey = (address: string) => normalizeLocation(address).replace(/^av\s+/, 'avenida ')
    .replace(/\s+(?:n|nro|numero)\s+(?=\d+[a-z]?$)/, ' ');
const cityKey = (locality?: string) => normalizeLocation(locality ?? '').replace(/ argentina$/, '');

const exactLocation = (work: Work) => {
    const street = streetKey(work.address);
    const city = cityKey(work.locality);
    const streetName = street.match(/^(.+)\s+\d+[a-z]?$/)?.[1];
    if (!streetName || !/[a-z]/.test(streetName) || /^(calle|avenida|pasaje|ruta|camino)$/.test(streetName)) return '';
    if (city) return 'address:' + street + '/' + city;
    const { latitude, longitude } = work;
    if (work.locationApproximate || latitude == null || longitude == null) return '';
    if (latitude === defaultMapCenter[0] && longitude === defaultMapCenter[1]) return '';
    return 'pin:' + street + '/' + latitude + '/' + longitude;
};

export const groupWorkSites = (works: Work[]) => {
    const ordered = [...works].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
    const byId = new Map(ordered.map((work) => [work.id, work]));
    const anchors = new Map<string, Work>();
    const groups = new Map<string, { site: Work; jobs: Work[] }>();
    for (const work of ordered) {
        const explicitSite = work.siteId ? byId.get(work.siteId) : undefined;
        const base = explicitSite?.userId === work.userId ? explicitSite : work;
        const location = exactLocation(base);
        const key = location && base.userId + '/' + location;
        const previous = key ? anchors.get(key) : undefined;
        const site = previous ?? base;
        if (key) anchors.set(key, site);
        const group = groups.get(site.id) ?? { site, jobs: [] };
        group.jobs.push(work);
        groups.set(site.id, group);
    }
    const priority = ['active', 'paused', 'planned', 'completed'] as const;
    return [...groups.values()].sort((a, b) => (b.jobs.at(-1)?.createdAt ?? '').localeCompare(a.jobs.at(-1)?.createdAt ?? ''))
        .map(({ site, jobs }) => ({
        site,
        jobs,
        status: priority.find((status) => jobs.some((job) => job.status === status)) ?? site.status,
        totals: {
            agreedBudget: jobs.reduce((sum, job) => sum + job.agreedBudget, 0),
            collectedAmount: jobs.reduce((sum, job) => sum + job.collectedAmount, 0),
            estimatedCosts: jobs.reduce((sum, job) => sum + job.estimatedCosts, 0),
        },
    }));
};
