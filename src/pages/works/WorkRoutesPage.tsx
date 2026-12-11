import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { subscribeToWorks } from '../../services/firestore/worksService';
import { subscribeToMovements } from '../../services/firestore/financeService';
import type { Movement, Work } from '../../types';
import { todayInArgentina, displayDate, money } from '../../utils/attendance';
import { buildRouteStops, directionsLinks, routeExpense, type WorkRoute } from '../../utils/workRoutes';
import { cents } from '../../utils/financeLedger';

const card = 'space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6';
const control = 'min-h-11 rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] px-3 text-sm';
const button = 'inline-flex min-h-10 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold disabled:opacity-50';
const primary = button + ' bg-[#F5C518] text-[#171717]';
const empty = (date: string): WorkRoute => ({
    id: crypto.randomUUID(), date, origin: '', workIds: [], movementIds: [], stops: [], actualKm: null, actualMinutes: null, revision: 0,
});
const action = async (user: User, input: Record<string, unknown>, signal?: AbortSignal) => {
    const response = await fetch('/api/works/routes', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify(input), signal,
    });
    const data = await response.json().catch(() => null) as { routes?: WorkRoute[]; route?: WorkRoute; error?: string } | null;
    if (!response.ok || !data) throw new Error(data?.error || 'No pudimos completar el recorrido.');
    return data;
};

export function WorkRoutesPage() {
    const { user } = useAuth();
    return user && <Workspace key={user.uid} user={user} />;
}
function Workspace({ user }: { user: User }) {
    const [params] = useSearchParams();
    const sought = params.get('route') ?? '';
    const [day, setDay] = useState(todayInArgentina);
    const [routes, setRoutes] = useState<WorkRoute[]>();
    const [works, setWorks] = useState<Work[]>([]);
    const [movements, setMovements] = useState<Movement[]>([]);
    const [draft, setDraft] = useState<WorkRoute>(() => empty(todayInArgentina()));
    const [chosen, setChosen] = useState('');
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const done = useRef(false);
    const [reload, setReload] = useState(0);
    useEffect(() => {
        const onError = (failure: Error) => setError(failure.message);
        const jobs = subscribeToWorks(user.uid, setWorks, onError);
        const costs = subscribeToMovements(user.uid, setMovements, onError, { account: 'myd' });
        return () => { jobs(); costs(); };
    }, [user]);
    useEffect(() => {
        const request = new AbortController();
        void action(user, { action: 'list' }, request.signal).then((data) => {
            if (request.signal.aborted) return;
            setRoutes(data.routes ?? []);
            const route = data.routes?.find(({ id }) => id === sought);
            if (route) { setDraft(route); setDay(route.date); }
        }).catch((failure: Error) => { if (!request.signal.aborted) setError(failure.message); });
        return () => request.abort();
    }, [user, sought, reload]);

    const stops = buildRouteStops(works, draft.workIds);
    const selectable = new Set(buildRouteStops(works, works.map(({ id }) => id)).flatMap((stop) => stop.jobs.map(({ id }) => id)));
    const displayStops = stops.length ? stops : draft.stops;
    const expenses = movements.filter((row) => routeExpense(row) && !row.workId && (!row.routeId || row.routeId === draft.id));
    const total = expenses.filter(({ id }) => draft.movementIds.includes(id)).reduce((sum, row) => sum + cents(row.amount), 0) / 100;
    const directions = draft.origin.trim() ? directionsLinks(draft.origin, displayStops) : [];
    const update = (changes: Partial<WorkRoute>) => { setDraft((current) => ({ ...current, ...changes })); setNotice(''); };
    const move = (index: number, step: number) => {
        const ordered = [...displayStops];
        const [stop] = ordered.splice(index, 1);
        ordered.splice(index + step, 0, stop);
        update({ workIds: ordered.flatMap(({ jobs }) => jobs.map(({ id }) => id)) });
    };

    const save = async (event: React.FormEvent) => {
        event.preventDefault();
        if (done.current) return;
        done.current = true; setSaving(true); setError(''); setNotice('');
        try {
            const { route } = await action(user, { ...draft, action: 'save' });
            if (!route) throw new Error('No pudimos verificar que el recorrido se guardó.');
            setDraft(route); setDay(route.date);
            setRoutes((current) => [route, ...(current ?? []).filter(({ id }) => id !== route.id)]);
            setNotice('Recorrido guardado.');
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos guardar el recorrido.');
        } finally { done.current = false; setSaving(false); }
    };

    return <div className="mx-auto max-w-5xl space-y-4">
        <Link to="/works" className="inline-flex min-h-10 items-center text-sm font-semibold hover:underline">← Volver a Obras</Link>
        <h1 className="text-2xl font-bold">Recorridos</h1>
        <section className={card}>
            <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-sm font-semibold">Día del recorrido
                    <input type="date" value={day} className={control} onChange={(event) => {
                        const date = event.target.value;
                        if (!date) return;
                        setDay(date);
                        if (!draft.revision) update({ date });
                    }} />
                </label>
                <button className={button} type="button" onClick={() => { setDraft(empty(day)); setNotice(''); setError(''); }}>Nuevo recorrido</button>
                <button className={button} type="button" onClick={() => setReload((n) => n + 1)}>Actualizar recorridos</button>
            </div>
            {!routes && !error && <p role="status">Cargando recorridos…</p>}
            {routes && !routes.some((route) => route.date === day) && <p className="text-sm text-[#525866]">No hay recorridos registrados para {displayDate(day)}.</p>}
            <ul className="flex flex-wrap gap-2">
                {routes?.filter((route) => route.date === day).map((route) => <li key={route.id}>
                    <button type="button" className={button} aria-pressed={draft.id === route.id} onClick={() => { setDraft(route); setNotice(''); setError(''); }}>
                        {route.origin} · {route.stops.length} {route.stops.length === 1 ? 'parada' : 'paradas'}
                    </button>
                </li>)}
            </ul>
        </section>
        <form onSubmit={save} className={card}>
            <h2 className="font-bold">{draft.revision ? 'Editar recorrido' : 'Planificar recorrido'}</h2>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
            <fieldset className="grid gap-3 sm:grid-cols-2" disabled={saving}>
                <label className="grid gap-1 text-sm font-semibold">Fecha planificada<input type="date" className={control} required value={draft.date} onChange={(event) => update({ date: event.target.value })} /></label>
                <label className="grid gap-1 text-sm font-semibold">Punto de partida
                    <input className={control} required maxLength={220} value={draft.origin} onChange={(event) => update({ origin: event.target.value })} placeholder="Ej. Av. Colón 100, Córdoba" />
                </label>
                <label className="grid gap-1 text-sm font-semibold">Agregar trabajo
                    <select className={control} value={chosen} onChange={(event) => setChosen(event.target.value)}>
                        <option value="">Elegí un trabajo</option>
                        {works.filter((work) => !draft.workIds.includes(work.id) && selectable.has(work.id))
                            .map((work) => <option key={work.id} value={work.id}>{work.name}{work.locality && ' · ' + work.locality}</option>)}
                    </select>
                </label>
                <button className={button + ' self-end'} type="button" disabled={!chosen || draft.workIds.length >= 40}
                    onClick={() => { update({ workIds: [...draft.workIds, chosen] }); setChosen(''); }}>Agregar al recorrido</button>
            </fieldset>
            <ol className="divide-y divide-[#E5E7EB]" aria-label="Paradas ordenadas">
                {displayStops.map((stop, index) => <li key={stop.id} className="space-y-1 py-2">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="grow font-semibold">{index + 1}. {stop.label}</span>
                        <button type="button" className={button} disabled={index === 0 || saving} onClick={() => move(index, -1)} aria-label={'Subir parada ' + (index + 1)}>↑</button>
                        <button type="button" className={button} disabled={index === displayStops.length - 1 || saving} onClick={() => move(index, 1)} aria-label={'Bajar parada ' + (index + 1)}>↓</button>
                    </div>
                    <ul className="flex flex-wrap gap-2">
                        {stop.jobs.map((job) => <li key={job.id}>
                            <button type="button" className={button} disabled={saving} aria-label={'Quitar trabajo ' + job.name}
                                onClick={() => update({ workIds: draft.workIds.filter((id) => id !== job.id) })}>{job.name} ×</button>
                        </li>)}
                    </ul>
                </li>)}
            </ol>
            {!!directions.length && <div className="flex flex-wrap gap-2">
                {directions.map((url, index) => <a key={url} href={url} target="_blank" rel="noreferrer" className={button}>
                    Abrir en Google Maps{directions.length > 1 ? ' · Tramo ' + (index + 1) : ''}
                </a>)}
            </div>}
            <fieldset className="grid gap-3 sm:grid-cols-2" disabled={saving}>
                <label className="grid gap-1 text-sm font-semibold">Kilómetros reales<input type="number" min="0" max="100000" step=".01" className={control}
                    value={draft.actualKm ?? ''} onChange={(event) => update({ actualKm: event.target.value === '' ? null : Number(event.target.value) })} /></label>
                <label className="grid gap-1 text-sm font-semibold">Tiempo real en minutos<input type="number" min="0" max="100000" step="1" className={control}
                    value={draft.actualMinutes ?? ''} onChange={(event) => update({ actualMinutes: event.target.value === '' ? null : Number(event.target.value) })} /></label>
            </fieldset>
            <fieldset disabled={saving} className="space-y-2">
                <legend className="font-semibold">Egresos vinculados de Caja MYD · {money(total)}</legend>
                <p className="text-sm text-[#525866]">Vinculá egresos generales de combustible, peajes o estacionamiento. <Link to="/finance" target="_blank" rel="noreferrer" className="underline">Abrir Caja MYD</Link></p>
                {draft.movementIds.filter((id) => !expenses.some((row) => row.id === id)).map((id) => <p key={id} className="text-sm">
                    Egreso vinculado fuera de la lista <button type="button" className={button}
                        onClick={() => update({ movementIds: draft.movementIds.filter((key) => key !== id) })}>Quitar vínculo</button>
                </p>)}
                {expenses.map((row) => <label className="flex min-h-10 items-center gap-2 text-sm" key={row.id}>
                    <input type="checkbox" checked={draft.movementIds.includes(row.id)} onChange={(event) => update({
                        movementIds: event.target.checked ? [...draft.movementIds, row.id] : draft.movementIds.filter((id) => id !== row.id),
                    })} />
                    {displayDate(row.date)} · {row.description} · {money(row.amount)}
                </label>)}
            </fieldset>
            <button type="submit" className={primary} disabled={saving || !draft.workIds.length}>{saving ? 'Guardando…' : 'Guardar recorrido'}</button>
        </form>
    </div>;
}
