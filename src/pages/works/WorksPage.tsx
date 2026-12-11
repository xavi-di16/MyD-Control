import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { driveAction } from '../../services/drive/driveService';
import type { ArchivedBudget } from '../../services/drive/archiveTypes';
import { useAuth } from '../../contexts/AuthContext';
import type { BudgetItem, Movement, WeeklyJournal, Work, WorkStatus } from '../../types';
import { subscribeToJournals } from '../../services/firestore/attendanceService';
import { subscribeToBudgets, subscribeToMovements } from '../../services/firestore/financeService';
import { createWork, deleteWork, groupExistingWorks, subscribeToWorks, updateSiteLocation, updateWork } from '../../services/firestore/worksService';
import { displayDate, journalLabor, money, workCosts } from '../../utils/attendance';
import { cents, isOperatingExpense } from '../../utils/financeLedger';
import { calculateWorkMetrics } from '../../utils/calculations';
import { mapPosition } from '../../utils/coordinates';
import { WorkForm } from './WorkForm';
import { WorkPayments } from './WorkPayments';
import { groupWorkSites } from '../../utils/workSites';
import { WorkLaborCosts } from './WorkLaborCosts';
import { WorkFilesPanel } from './WorkFilesPanel';
import { WorksMap, type WorkMarker } from './WorksMap';
import { workStatuses, workStatusOptions } from './workStatus';

const card = 'rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6';
const button = 'inline-flex min-h-11 items-center justify-center rounded-lg px-4 text-sm font-bold';
const primary = button + ' bg-[#F5C518] text-[#171717] hover:bg-[#E0AD00] disabled:opacity-50';
const secondary = button + ' border border-[#E5E7EB] bg-white text-[#171717] hover:bg-[#F5F6F8]';
const pathForWork = (id: string) => '/works/' + encodeURIComponent(id);

const StatusBadge = ({ status }: { status: WorkStatus }) => {
    const label = workStatuses[status];
    return (
        <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold"
            style={{ color: label.color, backgroundColor: label.background }}>
            <svg aria-hidden="true" className="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d={label.symbol} />
            </svg>
            {label.label}
        </span>
    );
};

const markersFromWorks = (works: Work[]): WorkMarker[] => works.flatMap((work) => {
    const position = mapPosition(work.latitude, work.longitude);
    return position ? [{ id: work.id, name: work.name, status: work.status, position }] : [];
});

const useWorks = (userId?: string) => {
    const [works, setWorks] = useState<Work[]>();
    const [error, setError] = useState('');
    useEffect(() => {
        if (!userId) return;
        return subscribeToWorks(userId, setWorks, (err) => setError(err.message));
    }, [userId]);
    return { works, error };
};

const WorkError = ({ error }: { error: string }) =>
    error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>;

export const WorksPage = () => {
    const { user } = useAuth();
    return user && <WorksOverview key={user.uid} userId={user.uid} />;
};

const WorksOverview = ({ userId }: { userId: string }) => {
    const { works, error } = useWorks(userId);
    const [filter, setFilter] = useState<'all' | WorkStatus>('all');
    const [query, setQuery] = useState('');
    const navigate = useNavigate();
    const openWork = useCallback((id: string) => navigate(pathForWork(id)), [navigate]);
    const groups = useMemo(() => groupWorkSites(works ?? []), [works]);
    const markers = useMemo(() => markersFromWorks(groups.map(({ site, status }) => ({ ...site, status }))), [groups]);
    const search = query.trim().toLocaleLowerCase('es');
    const filteredWorks = groups.filter(({ jobs }) => jobs.some((work) => (
        (filter === 'all' || work.status === filter)
        && [work.name, work.client, work.address, work.locality].some((value) => value?.toLocaleLowerCase('es').includes(search))
    )));

    return (
        <div className="space-y-6">
            <header className={card + ' flex flex-wrap items-center justify-between gap-3'}>
                <h1 className="text-2xl font-bold tracking-tight">Obras y mapa</h1>
                <div className="flex flex-wrap gap-2">
                    <Link to="/works/routes" className={secondary}>Recorridos</Link>
                    <Link to="/works/new" className={primary}>+ Nueva obra</Link>
                </div>
            </header>
            <WorkError error={error} />
            <section className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white" aria-labelledby="works-map-heading">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-[#171717] px-4 py-3 text-white sm:px-6">
                    <h2 id="works-map-heading" className="text-base font-bold">Mapa de todas las obras</h2>
                    {works && <p className="text-sm text-[#F5C518]">{markers.length} de {groups.length} ubicadas</p>}
                </div>
                <WorksMap label="Mapa general de obras" className="h-[56vh] min-h-80 max-h-[42rem]" markers={markers} onOpenWork={openWork} />
                <div className="flex flex-wrap gap-2 px-4 py-3 sm:px-6" aria-label="Estados de las obras">
                    {workStatusOptions.map(([status]) => <StatusBadge key={status} status={status} />)}
                </div>
            </section>
            <section className="space-y-3" aria-labelledby="works-list-heading">
                <div className="flex flex-wrap items-end justify-between gap-3">
                    <h2 id="works-list-heading" className="text-xl font-bold">Listado de obras</h2>
                    <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                        <input type="search" aria-label="Buscar en el listado" placeholder="Obra, cliente o ubicación" value={query}
                            onChange={(e) => setQuery(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm" />
                        <select aria-label="Filtrar listado por estado" value={filter}
                            onChange={(e) => setFilter(e.target.value as typeof filter)} className="min-h-11 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm">
                            <option value="all">Todos los estados</option>
                            {workStatusOptions.map(([status, { label }]) => <option key={status} value={status}>{label}</option>)}
                        </select>
                    </div>
                </div>
                {!works && !error && <p role="status" className="text-sm text-[#525866]">Cargando obras…</p>}
                {!!works && !filteredWorks.length && (
                    <p className={card + ' text-sm text-[#525866]'}>{works.length ? 'Ninguna obra coincide con la búsqueda.' : 'Todavía no hay obras cargadas.'}</p>
                )}
                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {filteredWorks.map(({ site: work, jobs, totals, status }) => {
                        const metrics = calculateWorkMetrics(totals);
                        return (
                            <li key={work.id} className="min-w-0">
                                <Link to={pathForWork(work.id)} className={card + ' block h-full transition hover:border-[#C49607] focus-visible:outline-2 focus-visible:outline-[#A47D00]'}>
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <h3 className="min-w-0 break-words text-base font-bold">{work.name}</h3>
                                        <StatusBadge status={status} />
                                    </div>
                                    {(work.address || work.locality) && <p className="mt-2 break-words text-sm text-[#525866]">{[work.address, work.locality].filter(Boolean).join(' · ')}</p>}
                                    {jobs.length > 1 && <p className="mt-1 text-sm font-semibold">{jobs.length} trabajos</p>}
                                    {work.client && <p className="mt-1 break-words text-sm text-[#525866]">{work.client}</p>}
                                    <dl className="mt-4 grid grid-cols-2 gap-2 border-t border-[#E5E7EB] pt-3 text-sm">
                                        <div><dt className="text-[#525866]">Presupuesto</dt><dd className="font-bold">{money(totals.agreedBudget)}</dd></div>
                                        <div><dt className="text-[#525866]">Por cobrar</dt><dd className="font-bold">{money(metrics.pendingCollection)}</dd></div>
                                    </dl>
                                </Link>
                            </li>
                        );
                    })}
                </ul>
            </section>
        </div>
    );
};

export const NewWorkPage = () => {
    const { user } = useAuth();
    const navigate = useNavigate();
    if (!user) return null;
    return (
        <div className="space-y-4">
            <Link to="/works" className="inline-flex min-h-11 items-center text-sm font-semibold hover:underline">← Volver a todas las obras</Link>
            <h1 className="text-2xl font-bold tracking-tight">Nueva obra</h1>
            <WorkForm onCancel={() => navigate('/works')} onSave={async (data) => {
                const id = await createWork({ userId: user.uid, ...data });
                navigate(pathForWork(id), { replace: true });
            }} />
        </div>
    );
};

export const WorkDetailPage = () => {
    const { user } = useAuth();
    const { workId } = useParams();
    return user && workId && <WorkDetail key={user.uid + '/' + workId} userId={user.uid} workId={workId} />;
};

const WorkDetail = ({ userId, workId }: { userId: string; workId: string }) => {
    const { user } = useAuth();
    const navigate = useNavigate();
    const { hash } = useLocation();
    const { works, error } = useWorks(userId);
    const groups = useMemo(() => groupWorkSites(works ?? []), [works]);
    const group = groups.find(({ jobs }) => jobs.some((job) => job.id === workId));
    const site = group?.site;
    const siteId = site?.id;
    const [fileParams, setFileParams] = useSearchParams();
    const fileWork = fileParams.get('archivos');
    const setFileWork = (id?: string) => setFileParams((current) => {
        const params = new URLSearchParams(current);
        if (id) params.set('archivos', id);
        else params.delete('archivos');
        return params;
    });
    const [mode, setMode] = useState<'add' | 'location' | Work>();
    const [actionError, setActionError] = useState('');
    const [costError, setCostError] = useState('');
    const [journals, setJournals] = useState<WeeklyJournal[]>();
    const [items, setItems] = useState<BudgetItem[]>();
    const [movements, setMovements] = useState<Movement[]>();
    const [savedBudgets, setSavedBudgets] = useState<ArchivedBudget[]>([]);
    const [grouping, setGrouping] = useState(false);
    const markers = markersFromWorks(group ? [{ ...group.site, status: group.status }] : []);

    useEffect(() => {
        if (!user) return;
        const controller = new AbortController();
        void driveAction(user, 'budgets', {}, controller.signal).then(({ budgets }) => {
            if (!controller.signal.aborted) setSavedBudgets(budgets ?? []);
        }).catch(() => {});
        return () => controller.abort();
    }, [user]);

    useEffect(() => { window.scrollTo(0, 0); }, []);
    useEffect(() => {
        if (siteId && hash === '#cobros') document.getElementById('cobros')?.scrollIntoView();
    }, [siteId, hash]);
    useEffect(() => {
        const reportError = (err: Error) => setCostError(err.message);
        const unsubscribeJournals = subscribeToJournals(userId, setJournals, reportError);
        const unsubscribeCosts = subscribeToBudgets(userId, setItems, reportError);
        const unsubscribeMovements = subscribeToMovements(userId, setMovements, reportError, { account: 'myd' });
        return () => { unsubscribeJournals(); unsubscribeCosts(); unsubscribeMovements(); };
    }, [userId]);

    const remove = async (job: Work) => {
        if (job.collectedAmount !== (job.legacyCollectedAmount ?? 0)) {
            setActionError('Revisá los cobros vinculados antes de eliminar este trabajo.');
            return;
        }
        if (movements?.some((row) => row.workId === job.id && row.type === 'expense')) {
            setActionError('Reasigná los egresos vinculados en Caja MYD antes de eliminar este trabajo.');
            return;
        }
        if (!window.confirm('¿Eliminar el trabajo ' + job.name + '?')) return;
        try {
            const remainingJobs = group?.jobs.filter((item) => item.id !== job.id) ?? [];
            await deleteWork(job.id, remainingJobs, site);
            setMode(undefined);
            navigate(remainingJobs.length ? pathForWork(remainingJobs[0].id) : '/works', { replace: true });
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'No se pudo eliminar el trabajo.');
        }
    };

    const ids = new Set(group?.jobs.map((job) => job.id));
    const labor = journalLabor(journals ?? []).filter((day) => ids.has(day.workId));
    const costs = workCosts((items ?? []).filter((item) => ids.has(item.workId)), labor);
    const linkedCosts = (movements ?? []).filter((row) => row.workId && ids.has(row.workId) && isOperatingExpense(row) && row.source !== 'payroll');
    const totalLinked = linkedCosts.reduce((sum, row) => sum + cents(row.amount), 0) / 100;
    const metrics = group && calculateWorkMetrics(group.totals);

    return (
        <div className="space-y-4">
            <Link to="/works" className="inline-flex min-h-11 items-center text-sm font-semibold hover:underline">← Volver a todas las obras</Link>
            <WorkError error={error || actionError} />
            {!works && !error && <p role="status" className="text-sm text-[#525866]">Cargando obra…</p>}
            {works && !group && <p className={card}>No encontramos esa obra.</p>}
            {group && site && metrics && fileWork && user && group.jobs.some((job) => job.id === fileWork) ? (
                <section className="space-y-3">
                    <header className={card + ' flex flex-wrap items-center justify-between gap-2'}>
                        <h1 className="text-lg font-bold">{group.jobs.find((job) => job.id === fileWork)?.name} · Archivos</h1>
                        <button className={secondary} type="button" onClick={() => setFileWork(undefined)}>Volver al trabajo</button>
                    </header>
                    <WorkFilesPanel key={fileWork} user={user} workId={fileWork} />
                </section>
            ) : group && site && metrics && (
                <>
                    <header className={card + ' space-y-3'}>
                        <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="min-w-0 space-y-2">
                                <h1 className="break-words text-2xl font-bold tracking-tight">{site.name}</h1>
                                <StatusBadge status={group.status} />
                                <p className="break-words text-sm text-[#525866]">{[site.address, site.locality].filter(Boolean).join(' · ')}</p>
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" onClick={() => setMode('location')} className={secondary}>Editar ubicación</button>
                                <button type="button" onClick={() => setMode('add')} className={primary}>+ Agregar trabajo</button>
                            </div>
                        </div>
                        <dl className="grid grid-cols-1 gap-2 text-sm sm:grid-cols-3">
                            {([
                                ['Total presupuestado', group.totals.agreedBudget],
                                ['Importe cobrado', group.totals.collectedAmount],
                                ['Saldo por cobrar', metrics.pendingCollection],
                            ] as const).map(([label, value]) => (
                                <div className="rounded-lg bg-[#F5F6F8] p-3" key={label}><dt className="text-[#525866]">{label}</dt><dd className="font-bold">{money(value)}</dd></div>
                            ))}
                        </dl>
                    </header>
                    {mode === 'location' && <WorkForm key="location" work={site} locationOnly onCancel={() => setMode(undefined)} onSave={async (data) => {
                        const { address, locality, latitude, longitude, locationApproximate } = data;
                        await updateSiteLocation(site.id, group.jobs.map((job) => job.id),
                            { address, locality: locality ?? '', latitude, longitude, locationApproximate: locationApproximate ?? false });
                        setMode(undefined);
                    }} />}
                    {mode === 'add' && (!mapPosition(site.latitude, site.longitude)
                        ? <p className={card}>Marcá la ubicación de la obra para agregar un trabajo.</p>
                        : <WorkForm key="new-job" site={site} onCancel={() => setMode(undefined)} onSave={async (data) => {
                            await createWork({ userId, ...data, siteId: site.id }, group.jobs.map((job) => job.id));
                            setMode(undefined);
                        }} />)}
                    <section className={card + ' space-y-3'} aria-labelledby="site-jobs">
                        <h2 id="site-jobs" className="text-lg font-bold">Trabajos de la obra</h2>
                        {group.jobs.map((job) => {
                            const savedBudget = savedBudgets.find((record) => record.workId === job.id);
                            return <article key={job.id} className="space-y-2 rounded-lg border border-[#E5E7EB] p-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h3 className="font-bold">{job.name}</h3><StatusBadge status={job.status} />
                                </div>
                                <p className="text-sm text-[#525866]">{[
                                    job.client, job.startDate && 'Inicio ' + displayDate(job.startDate),
                                    job.estimatedEndDate && 'Finalización estimada ' + displayDate(job.estimatedEndDate),
                                    'Presupuesto ' + money(job.agreedBudget),
                                ].filter(Boolean).join(' · ')}</p>
                                <div className="space-y-1" aria-label={'Cobros de ' + job.name}>
                                    <p className="text-sm"><strong>Cobrado {money(job.collectedAmount)}</strong>
                                        {' · Pendiente ' + money(Math.max(0, job.agreedBudget - job.collectedAmount))}</p>
                                    {job.agreedBudget > 0 && <div className="h-2 max-w-md overflow-hidden rounded-full bg-[#E5E7EB]" aria-hidden="true">
                                        <div className="h-full rounded-full bg-[#F5C518]" style={{ width: Math.max(0, Math.min(100, 100 * job.collectedAmount / job.agreedBudget)) + '%' }} />
                                    </div>}
                                </div>
                                {job.description && <p className="whitespace-pre-wrap text-sm">{job.description}</p>}
                                {typeof mode === 'object' && mode.id === job.id
                                    ? <WorkForm key={job.id} site={site} work={mode} onCancel={() => setMode(undefined)} onSave={async (data) => {
                                        const { address: _address, locality: _locality, latitude: _latitude, longitude: _longitude,
                                            locationApproximate: _locationApproximate, ...jobFields } = data;
                                        await updateWork(job.id, jobFields);
                                        setMode(undefined);
                                    }} />
                                    : <div className="flex flex-wrap gap-2">
                                        <button type="button" className={secondary} onClick={() => { setFileWork(job.id); window.scrollTo(0, 0); }}>Archivos</button>
                                        {savedBudget && <a href={savedBudget.url} target="_blank" rel="noreferrer" className={primary}>Abrir presupuesto PDF</a>}
                                        <Link to={'/documents/budget?work=' + encodeURIComponent(job.id)} state={{ returnWorkId: job.id, editSavedBudget: !!savedBudget }}
                                            className={savedBudget ? secondary : primary}>{savedBudget ? 'Editar presupuesto' : 'Presupuesto PDF'}</Link>
                                        <button type="button" onClick={() => setMode(job)} className={secondary}>Editar trabajo</button>
                                        <button type="button" onClick={() => void remove(job)} className={secondary + ' text-red-700'}>Eliminar trabajo</button>
                                    </div>}
                            </article>;
                        })}
                        {groups.length > 1 && <details className="border-t border-[#E5E7EB] pt-2">
                            <summary className="cursor-pointer text-sm font-semibold">Agrupar trabajos de otra ficha</summary>
                            <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={async (event) => {
                                event.preventDefault();
                                const selected = new FormData(event.currentTarget).get('otherSite');
                                const other = groups.find((item) => item.site.id === selected && item.site.id !== site.id);
                                if (!other || grouping || !window.confirm('¿Agrupar estos trabajos en ' + site.name + '?')) return;
                                setGrouping(true);
                                setActionError('');
                                try {
                                    await groupExistingWorks(site.id, [...group.jobs, ...other.jobs].map((job) => job.id));
                                } catch (err) {
                                    setActionError(err instanceof Error ? err.message : 'No se pudieron agrupar los trabajos.');
                                } finally {
                                    setGrouping(false);
                                }
                            }}>
                                <label className="grid min-w-0 flex-1 gap-1 text-xs font-semibold">Otra ficha en la misma ubicación
                                    <select className="min-h-11 min-w-0 rounded-lg border border-[#E5E7EB] px-2 text-sm" name="otherSite" required defaultValue="">
                                        <option value="">Seleccioná una obra</option>
                                        {groups.filter((item) => item.site.id !== site.id).map(({ site: other }) => (
                                            <option key={other.id} value={other.id}>{[other.name, other.address].filter(Boolean).join(' · ')}</option>
                                        ))}
                                    </select>
                                </label>
                                <button className={secondary} disabled={grouping}>{grouping ? 'Agrupando…' : 'Agrupar trabajos'}</button>
                            </form>
                        </details>}
                    </section>
                    <WorkPayments key={site.id} site={site} jobs={group.jobs} openHistory={hash === '#cobros'} />
                    {markers.length ? (
                        <details className="overflow-hidden rounded-xl border border-[#E5E7EB] bg-white">
                            <summary className="cursor-pointer p-3 font-semibold">Mapa de la obra{site.locationApproximate ? ' · Ubicación aproximada' : ''}</summary>
                            <WorksMap label={'Mapa de ' + site.name} className="h-80 sm:h-96" markers={markers} />
                        </details>
                    ) : <p className={card + ' text-sm text-[#525866]'}>La obra todavía no tiene una ubicación marcada.</p>}
                    <WorkError error={costError} />
                    {journals && items && movements && <div className={card}>
                        <WorkLaborCosts labor={labor} agreedBudget={group.totals.agreedBudget}
                            totalRecordedCost={[...costs.values()].reduce((sum, amount) => sum + amount, 0) + totalLinked}
                            linkedCosts={linkedCosts} totalLinked={totalLinked} works={group.jobs} />
                    </div>}
                </>
            )}
        </div>
    );
};
