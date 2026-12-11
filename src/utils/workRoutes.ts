import type { Movement, Work } from '../types/index.js';
import { groupWorkSites, normalizeLocation } from './workSites.js';
import { mapPosition } from './coordinates.js';

export type RouteStop = { id: string; label: string; location: string; jobs: { id: string; name: string }[] };
export interface WorkRoute {
    id: string; date: string; origin: string; workIds: string[]; stops: RouteStop[]; movementIds: string[];
    actualKm: number | null; actualMinutes: number | null; revision: number;
}

export const buildRouteStops = (works: Work[], workIds: string[]) => {
    const catalog = new Map(groupWorkSites(works).flatMap(({ site, jobs }) => jobs.map((job) => [job.id, { site, job }] as const)));
    const stops = new Map<string, RouteStop>();
    for (const jobId of new Set(workIds)) {
        const group = catalog.get(jobId);
        if (!group) continue;
        const { site, job } = group;
        const address = [site.address, site.locality].filter(Boolean).join(', ');
        const pin = site.locationApproximate ? null : mapPosition(site.latitude, site.longitude);
        const location = pin?.join(',') || address;
        if (!location) continue;
        const street = normalizeLocation(site.address).replace(/^av /, 'avenida ').replace(/\s+(?:nro|numero)\s+(?=\d)/, ' ');
        const city = normalizeLocation(site.locality ?? '').replace(/ argentina$/, '');
        const key = street && city ? 'address/' + street + '/' + city : pin ? 'point/' + pin.join('/') : 'site/' + site.id;
        const stop = stops.get(key) ?? { id: key, label: address || site.name, location, jobs: [] };
        stop.jobs.push({ id: job.id, name: job.name });
        stops.set(key, stop);
    }
    return [...stops.values()];
};

export const directionsLinks = (origin: string, stops: RouteStop[]) => {
    const links: string[] = [];
    for (let index = 0; index < stops.length; index += 4) {
        const segment = stops.slice(index, index + 4);
        const input = new URLSearchParams({ api: '1', travelmode: 'driving',
            origin: index ? stops[index - 1].location : origin,
            destination: segment.at(-1)!.location,
        });
        if (segment.length > 1) input.set('waypoints', segment.slice(0, -1).map(({ location }) => location).join('|'));
        links.push('https://www.google.com/maps/dir/?' + input.toString());
    }
    return links;
};

export const routeExpense = (row: Pick<Movement, 'account' | 'type' | 'source' | 'financeKind' | 'subcategoryId' | 'category' | 'description'>) =>
    row.account === 'myd' && row.type === 'expense' && !row.source && !row.financeKind
    && (row.subcategoryId === 'fuel' || row.subcategoryId === 'tolls'
        || /\b(combustible|peajes?|estacionamiento|nafta|gasoil)\b/.test(normalizeLocation(row.category + ' ' + row.description)));
