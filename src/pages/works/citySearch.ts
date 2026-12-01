import { defaultMapCenter, mapPosition, type MapPosition } from '../../utils/coordinates';
import { normalizeLocation } from '../../utils/workSites';

export interface City {
    label: string;
    position: MapPosition;
}

interface CitySearchResponse {
    features?: {
        geometry?: { coordinates?: [number, number] };
        properties?: { name?: string; city?: string; state?: string; country?: string; street?: string; housenumber?: string };
    }[];
}

const searches = new Map<string, City[]>();

export const findAddress = async (address: string, locality: string, center: MapPosition, signal: AbortSignal) => {
    const number = address.trim().match(/\b(\d+[a-z]?)\s*$/i)?.[1];
    if (!number) return null;
    const street = normalizeLocation(address.slice(0, address.lastIndexOf(number))).replace(/^(avenida|av|calle) /, '');
    const city = normalizeLocation(locality.split(',')[0]);
    const url = new URL(import.meta.env.VITE_CITY_SEARCH_URL || 'https://photon.komoot.io/api/');
    url.search = new URLSearchParams({ q: address + ', ' + locality, limit: '8',
        lat: String(center[0]), lon: String(center[1]) }).toString();
    const response = await fetch(url, { signal });
    if (!response.ok) return null;
    const data: CitySearchResponse = await response.json();
    for (const feature of data.features ?? []) {
        const place = feature.properties;
        if (place?.housenumber?.toLowerCase() !== number.toLowerCase()) continue;
        if (normalizeLocation(place.city ?? '') !== city) continue;
        const candidate = normalizeLocation(place.street ?? place.name ?? '').replace(/^(avenida|av|calle) /, '');
        if (!street || candidate !== street) continue;
        const point = feature.geometry?.coordinates;
        const position = mapPosition(point?.[1], point?.[0]);
        if (position) return position;
    }
    return null;
};

export const searchCities = async (query: string, signal: AbortSignal): Promise<City[]> => {
    const key = query.trim().toLocaleLowerCase('es');
    const cached = searches.get(key);
    if (cached) return cached;

    const url = new URL(import.meta.env.VITE_CITY_SEARCH_URL || 'https://photon.komoot.io/api/');
    url.searchParams.set('q', query.trim());
    url.searchParams.set('limit', '6');
    url.searchParams.set('lat', String(defaultMapCenter[0]));
    url.searchParams.set('lon', String(defaultMapCenter[1]));
    for (const layer of ['city', 'district', 'locality']) url.searchParams.append('layer', layer);

    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('El buscador de localidades no respondió. Podés marcar la ubicación directamente en el mapa.');
    const data: CitySearchResponse = await response.json();
    if (!Array.isArray(data.features)) throw new Error('El buscador no devolvió localidades válidas.');
    const results = new Map<string, City>();
    for (const feature of data.features) {
        const point = feature.geometry?.coordinates;
        const position = mapPosition(point?.[1], point?.[0]);
        const place = feature.properties;
        if (!position || !place?.name) continue;
        const label = [...new Set([place.name, place.city, place.state, place.country].filter(Boolean))].join(', ');
        if (!results.has(label)) results.set(label, { label, position });
    }

    const cities = [...results.values()];
    if (searches.size >= 50) searches.clear();
    searches.set(key, cities);
    return cities;
};
