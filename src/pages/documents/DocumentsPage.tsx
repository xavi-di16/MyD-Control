import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { ArchivedDocument } from '../../services/drive/archiveTypes';
import { driveAction } from '../../services/drive/driveService';
import { displayDate } from '../../utils/attendance';
import { reportingDate } from '../../utils/companySummary';
import { normalizeLocation } from '../../utils/workSites';

const choices = [
    { to: '/documents/budget', title: 'Crear un presupuesto', description: 'Alcance del trabajo, precio y forma de pago.' },
    { to: '/documents/report', title: 'Crear un informe', description: 'Informe técnico con los datos del cliente y el detalle del trabajo.' },
];

export const DocumentsPage = () => (
    <section className="mx-auto max-w-4xl space-y-4" aria-labelledby="documents-heading">
        <h1 id="documents-heading" className="text-2xl font-bold tracking-tight">Documentos</h1>
        <div className="grid gap-3 sm:grid-cols-2">
            {choices.map(({ to, title, description }) => (
                <Link key={to} to={to} className="flex min-h-24 items-center gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 hover:border-[#C49607] focus-visible:outline-2 focus-visible:outline-[#A47D00] sm:p-5">
                    <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[#FFF3BF]" aria-hidden="true">
                        <svg className="size-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8m-6-6 6 6m-6-6v6h6M8 13h8m-8 4h6" />
                        </svg>
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block font-bold">{title}</span>
                        <span className="block text-sm text-[#525866]">{description}</span>
                    </span>
                    <span aria-hidden="true">›</span>
                </Link>
            ))}
        </div>
        <DocumentLibrary />
    </section>
);

const field = 'grid min-w-0 gap-1 text-sm font-semibold';
const control = 'min-h-11 w-full min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm';
const types = { budget: 'Presupuesto', technical: 'Informe técnico', company: 'Informe de empresa', upload: 'Archivo' };

const DocumentLibrary = () => {
    const { user } = useAuth();
    const [documents, setDocuments] = useState<ArchivedDocument[]>();
    const [error, setError] = useState('');
    const [category, setCategory] = useState<'budget' | 'report' | 'files'>('budget');
    const [query, setQuery] = useState('');
    const [client, setClient] = useState('');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [type, setType] = useState('');

    useEffect(() => {
        if (!user) return;
        const request = new AbortController();
        void driveAction(user, 'library', {}, request.signal).then((result) => {
            if (!request.signal.aborted) setDocuments(result.documents ?? []);
        }).catch((error: Error) => {
            if (!request.signal.aborted) setError(error.message);
        });
        return () => request.abort();
    }, [user]);

    const group = (documents ?? []).filter((document) => category === 'files' ? document.kind === 'upload'
        : category === 'budget' ? document.kind === 'budget' : document.kind === 'technical' || document.kind === 'company');
    const clients = [...new Set(group.map((document) => document.client).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
    const term = normalizeLocation(query);
    const display = group.map((document) => {
        const date = new Date(document.createdAt);
        return { ...document, day: Number.isNaN(date.valueOf()) ? '' : reportingDate(date) };
    }).filter((document) => (!term || normalizeLocation([document.name, document.client, document.workName, document.number].join(' ')).includes(term))
        && (!client || document.client === client) && (!from || document.day >= from) && (!to || (!!document.day && document.day <= to))
        && (category !== 'report' || !type || document.kind === type));
    return (
        <section className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6" aria-labelledby="saved-documents-heading">
            <h2 id="saved-documents-heading" className="text-lg font-bold">Documentos guardados</h2>
            <div className="flex flex-wrap gap-2">
                {([['budget', 'Presupuestos'], ['report', 'Informes'], ['files', 'Archivos']] as const).map(([value, label]) => (
                    <button key={value} type="button" aria-pressed={category === value}
                        className={'min-h-11 rounded-lg px-4 text-sm font-semibold ' + (category === value ? 'bg-[#171717] text-white' : 'border border-[#E5E7EB]')}
                        onClick={() => { setCategory(value); setClient(''); }}>{label}</button>
                ))}
            </div>
            <div className="grid gap-3 border-b border-[#E5E7EB] pb-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className={field}>Buscar documento
                    <input className={control} type="search" placeholder="Nombre, cliente, obra o número" value={query} onChange={(event) => setQuery(event.target.value)} />
                </label>
                <div className={field}>
                    <label htmlFor="document-filter-client">Cliente</label>
                    <select id="document-filter-client" className={control} value={client} onChange={(event) => setClient(event.target.value)}>
                        <option value="">Todos los clientes</option>
                        {clients.map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                </div>
                {category === 'report' && <div className={field}>
                    <label htmlFor="document-filter-type">Tipo de informe</label>
                    <select id="document-filter-type" className={control} value={type} onChange={(event) => setType(event.target.value)}>
                        <option value="">Todos los informes</option><option value="technical">Técnico</option><option value="company">De empresa</option>
                    </select>
                </div>}
                <label className={field}>Desde
                    <input className={control} type="date" max={to || undefined} value={from} onChange={(event) => setFrom(event.target.value)} />
                </label>
                <label className={field}>Hasta
                    <input className={control} type="date" min={from || undefined} value={to} onChange={(event) => setTo(event.target.value)} />
                </label>
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {!documents && !error && <p role="status" className="text-sm text-[#525866]">Cargando documentos…</p>}
            {documents && display.length === 0 && <p className="text-sm text-[#525866]">
                {group.length ? 'Ningún documento coincide con la búsqueda.' : category === 'budget' ? 'Todavía no hay presupuestos guardados.' : category === 'report' ? 'Todavía no hay informes guardados.' : 'Todavía no hay archivos guardados.'}
            </p>}
            {!!display.length && <ul className="divide-y divide-[#E5E7EB]">
                {display.map((document) => <li key={document.kind + '/' + document.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="min-w-0 flex-1 text-sm">
                        <p className="break-words font-semibold">{document.name}</p>
                        <p className="break-words text-[#525866]">{[document.kind === 'upload' && document.workId ? 'Archivo del trabajo' : types[document.kind], document.client, document.number].filter(Boolean).join(' · ')}</p>
                        {document.day && <time className="text-xs text-[#525866]" dateTime={document.day}>Creado el {displayDate(document.day)}</time>}
                    </div>
                    {document.workId && <Link to={'/works/' + encodeURIComponent(document.workId) + '?archivos=' + encodeURIComponent(document.workId)}
                        className="font-semibold underline">Ver en el trabajo</Link>}
                    <a href={document.url} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold">Abrir en Drive</a>
                </li>)}
            </ul>}
        </section>
    );
};
