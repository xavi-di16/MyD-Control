import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { saveDocumentAmounts, subscribeToWorks } from '../../services/firestore/worksService';
import { subscribeToBudgets, workPaymentMethods } from '../../services/firestore/financeService';
import type { BudgetItem, Work } from '../../types';
import { money, todayInArgentina } from '../../utils/attendance';
import { parseBudgetPrice } from '../../utils/budgetPrice';
import { groupWorkSites } from '../../utils/workSites';
import { summaryPeriodLabel, type ReportingPeriod } from '../../utils/companySummary';
import type { ArchivedBudget } from '../../services/drive/archiveTypes';
import { driveAction } from '../../services/drive/driveService';
import { renderWeeklyPrint, weeklyPrintData } from './weeklyPrint';
import type { WeeklySummary } from '../../utils/weeklySummary';
import { renderLegacyDocument, type PrintDraft, type PrintSection } from './legacyPrintDocument';

const input = 'w-full min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-base';
const label = 'grid gap-1 text-sm font-semibold';
const button = 'min-h-11 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm font-bold';

const applyWork = (draft: PrintDraft, work: Work, budget: boolean): PrintDraft => ({
    ...draft,
    client: work.client,
    detail: [work.address, work.locality].filter(Boolean).join(' · ') || work.name,
    ...(budget && {
        description: work.description || work.name,
        price: '$ ' + work.agreedBudget.toLocaleString('es-AR'),
        ...(work.estimatedEndDate && { deadline: work.estimatedEndDate.split('-').reverse().join('/') }),
    }),
});

export const DocumentComposer = ({ kind, reportContext }: { kind: 'budget' | 'report'; reportContext?: 'budget' | 'company' }) => {
    const { user } = useAuth();
    const { state: routeState } = useLocation();
    const [params] = useSearchParams();
    const budget = kind === 'budget';
    const technical = reportContext === 'budget';
    const company = reportContext === 'company';
    const storageKey = 'myd-drive-draft/' + user?.uid + '/' + (budget ? 'budget' : company ? 'company' : technical ? 'technical' : 'report');
    const [restored] = useState(() => {
        try {
            return params.has('drive') && window.sessionStorage.getItem(storageKey)
                ? JSON.parse(window.sessionStorage.getItem(storageKey)!) as { draft: PrintDraft; state?: typeof routeState; reportId?: string; standaloneName?: string }
                : undefined;
        } catch {
            return undefined;
        }
    });
    const state = routeState ?? restored?.state;
    const period: ReportingPeriod | undefined = state?.period;
    const weekly: WeeklySummary | undefined = state?.weekly;
    const [reportId] = useState(() => restored?.reportId || crypto.randomUUID());
    const preferredWork: string = params.get('work') ?? state?.workId ?? '';
    const editSavedBudget = state?.editSavedBudget === true;
    const [works, setWorks] = useState<Work[]>([]);
    const [items, setItems] = useState<BudgetItem[]>([]);
    const [workId, setWorkId] = useState(preferredWork);
    const [standaloneName, setStandaloneName] = useState(restored?.standaloneName ?? '');
    const [error, setError] = useState('');
    const [ready, setReady] = useState(false);
    const [saving, setSaving] = useState(false);
    const [archiving, setArchiving] = useState(false);
    const [archiveError, setArchiveError] = useState(() => {
        const result = params.get('drive');
        if (result === 'permission') return 'Google Drive necesita permiso para guardar archivos. Volvé a autorizar desde Configuración.';
        return result === 'error' ? 'Google Drive no pudo autorizar la conexión.' : '';
    });
    const [archiveUrl, setArchiveUrl] = useState('');
    const [storedBudget, setStoredBudget] = useState<{ record: ArchivedBudget; draft: PrintDraft } | null>();
    const archiveBusy = useRef(false);
    const [financeError, setFinanceError] = useState('');
    const [notice, setNotice] = useState('');
    const [received, setReceived] = useState('');
    const operation = useRef<{ id: string; createdAt: string }>(null);
    const busy = useRef(false);
    const frame = useRef<HTMLIFrameElement>(null);
    const prefilled = useRef(!!restored?.draft || !!state?.budgetDraft || !!state?.client);
    const [draft, setDraft] = useState<PrintDraft>(() => {
        if (restored?.draft) return restored.draft;
        if (budget && state?.budgetDraft) return state.budgetDraft as PrintDraft;
        const date = todayInArgentina();
        return {
            number: company && period ? period.end.replaceAll('-', '') + '-' + reportId.slice(0, 6).toUpperCase() : '#001-' + date.slice(0, 4),
            date: company && period ? period.end : date,
            client: company ? 'M&D Construcciones' : state?.client ?? '',
            detail: company && period ? summaryPeriodLabel(period) : state?.detail ?? '',
            description: state?.reportText ?? '', sections: [], notes: '',
            price: '$ 0.00', deadline: 'A coordinar según disponibilidad', payment: '',
        };
    });

    useEffect(() => {
        if (restored) window.sessionStorage.removeItem(storageKey);
    }, [restored, storageKey]);

    useEffect(() => {
        if (!user || !budget || !workId) return;
        const request = new AbortController();
        void driveAction(user, 'budget', { workId }, request.signal).then(({ document }) => {
            if (request.signal.aborted) return;
            setStoredBudget(document ?? null);
            if (document && editSavedBudget && workId === preferredWork && !restored) {
                prefilled.current = true;
                setDraft(document.draft);
            }
        }).catch(() => {
            if (!request.signal.aborted) setStoredBudget(null);
        });
        return () => request.abort();
    }, [user, budget, workId, editSavedBudget, preferredWork, restored]);

    useEffect(() => {
        if (!user || company) return;
        const onError = (err: Error) => setError(err.message);
        const undoWorks = subscribeToWorks(user.uid, (records) => {
            const jobs = groupWorkSites(records).flatMap(({ site, jobs }) => jobs.map((job) => ({
                ...job, address: site.address, locality: site.locality,
            })));
            setWorks(jobs);
            const work = jobs.find((job) => job.id === preferredWork);
            if (work && !prefilled.current) {
                prefilled.current = true;
                setDraft((previous) => applyWork(previous, work, budget));
            }
        }, onError);
        const undoItems = budget ? subscribeToBudgets(user.uid, setItems, onError) : undefined;
        return () => { undoWorks(); undoItems?.(); };
    }, [user, budget, company, preferredWork]);

    useEffect(() => {
        const document = frame.current?.contentDocument;
        if (!ready || !document) return;
        renderLegacyDocument(document, draft, kind, company);
        if (company && weekly) renderWeeklyPrint(document, weeklyPrintData(weekly));
    }, [draft, kind, ready, company, weekly]);

    const selectedWork = works.find((work) => work.id === workId);
    const receivedAmount = Number(received);

    const loadWork = (work?: Work) => {
        prefilled.current = true;
        if (work) setDraft((previous) => applyWork(previous, work, budget));
    };

    const chooseWork = (id: string) => {
        setWorkId(id);
        setStoredBudget(null);
        setArchiveError('');
        setArchiveUrl('');
        setReceived('');
        setFinanceError('');
        setNotice('');
        operation.current = null;
        loadWork(works.find((work) => work.id === id));
    };

    const saveAmounts = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (busy.current || !user || !selectedWork) return;
        const agreedBudget = budget ? parseBudgetPrice(draft.price) : undefined;
        setFinanceError('');
        setNotice('');
        if (budget && agreedBudget === undefined) {
            setFinanceError('Ingresá un precio total válido en pesos. Por ejemplo, $ 120.000,50.');
            return;
        }
        const form = new FormData(event.currentTarget);
        const date = String(form.get('date') ?? '');
        const paymentMethod = String(form.get('method') ?? 'transfer') as keyof typeof workPaymentMethods;
        const reference = [budget ? 'Presupuesto' : 'Informe', draft.number.trim()].filter(Boolean).join(' ');
        if (!budget && !receivedAmount) return;

        if (receivedAmount) operation.current ??= { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
        const payment = receivedAmount && operation.current
            ? { ...operation.current, userId: user.uid, amount: receivedAmount, date, paymentMethod, reference } : undefined;
        busy.current = true;
        setSaving(true);
        try {
            await saveDocumentAmounts(selectedWork.id, agreedBudget, payment);
            operation.current = null;
            setReceived('');
            setNotice(payment ? (budget ? 'Presupuesto actualizado y cobro registrado en Caja MYD.' : 'Cobro registrado en Caja MYD.')
                : 'Importe del presupuesto actualizado en la obra.');
        } catch (err) {
            setFinanceError(err instanceof Error ? err.message : 'No se pudieron guardar los importes.');
        } finally {
            busy.current = false;
            setSaving(false);
        }
    };

    const savePdf = async () => {
        if (!user || archiveBusy.current || (workId && !selectedWork) || (company && !period)) return;
        if (budget && !workId && !standaloneName.trim()) {
            setArchiveError('Ingresá el nombre de la obra para guardar el presupuesto.');
            return;
        }
        archiveBusy.current = true;
        setArchiving(true);
        setArchiveError('');
        try {
            if (company) {
                const { report } = await driveAction(user, 'save-report', { id: reportId, period, digest: state?.digest, observations: state?.observations ?? '' });
                if (!report) throw new Error('No pudimos confirmar el cierre guardado.');
                setArchiveUrl(report.url);
            } else if (budget) {
                const { budget: record } = await driveAction(user, 'save-budget', { id: reportId, workId, workName: standaloneName, draft });
                if (!record) throw new Error('No pudimos confirmar el presupuesto guardado.');
                if (workId) setStoredBudget({ record, draft });
                setArchiveUrl(record.url);
            } else {
                const { technicalReport } = await driveAction(user, 'save-technical-report', { id: reportId, workId, draft });
                if (!technicalReport) throw new Error('No pudimos confirmar el informe guardado.');
                setArchiveUrl(technicalReport.url);
            }
        } catch (err) {
            setArchiveError(err instanceof Error ? err.message : 'No se pudo guardar el PDF.');
        } finally {
            archiveBusy.current = false;
            setArchiving(false);
        }
    };

    const loadItems = () => {
        const selected = items.filter((item) => item.workId === workId);
        const groups = new Map<string, string[]>();
        const names = { material: 'Materiales', labor: 'Mano de obra', other: 'Otros trabajos' };
        for (const item of selected) {
            const group = names[item.type];
            const lines = groups.get(group) ?? [];
            lines.push(item.description + (item.quantity === 1 ? '' : ' (×' + item.quantity.toLocaleString('es-AR') + ')'));
            groups.set(group, lines);
        }
        setDraft((previous) => ({
            ...previous,
            sections: [...previous.sections, ...[...groups].map(([title, lines]) => ({ title, content: lines.join('\n') }))],
        }));
    };

    const updateSection = (index: number, key: keyof PrintSection, value: string) =>
        setDraft((previous) => ({
            ...previous, sections: previous.sections.map((section, i) => i === index ? { ...section, [key]: value } : section),
        }));

    const template = budget ? 'presupuesto' : 'informe';
    const workQuery = workId ? '?work=' + encodeURIComponent(workId) : '';
    const currentBudget = storedBudget?.record.workId === workId ? storedBudget : undefined;
    const driveReturn = company ? '/reports/document'
        : '/documents/' + (budget ? 'budget' : technical ? 'technical-report' : 'report') + workQuery;
    const returnWorkId: string | undefined = state?.returnWorkId;
    const backToFiles = state?.returnFiles === true && returnWorkId;
    const from = backToFiles ? '/works/' + encodeURIComponent(backToFiles) + '?archivos=' + encodeURIComponent(backToFiles) : technical ? '/documents/budget' + workQuery : company ? '/reports'
        : returnWorkId ? '/works/' + encodeURIComponent(returnWorkId) : '/documents';
    return (
        <div className="space-y-4">
            <Link to={from} state={technical ? { budgetDraft: state?.budgetDraft, returnWorkId } : undefined} className="text-sm font-semibold hover:underline">
                ← {backToFiles ? 'Volver a Archivos' : technical ? 'Volver al presupuesto' : company ? 'Volver a Informes y Cierres' : returnWorkId ? 'Volver a la obra' : 'Volver a Documentos'}
            </Link>
            <section className="space-y-4 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <h1 className="text-2xl font-bold">{budget ? 'Presupuesto para el cliente' : company ? 'Informe de la empresa' : technical ? 'Informe técnico del presupuesto' : 'Informe técnico'}</h1>
                    <button type="button" disabled={archiving || saving || (company ? !period || !!archiveUrl : !!workId && (!selectedWork || (editSavedBudget && storedBudget === undefined)))}
                        className="min-h-11 rounded-lg bg-[#F5C518] px-4 text-sm font-bold disabled:opacity-50" onClick={() => void savePdf()}>
                        {archiving ? 'Guardando PDF…' : company ? 'Guardar cierre PDF' : budget ? 'Guardar presupuesto PDF' : 'Guardar informe PDF'}
                    </button>
                </header>
                {company && !period && <p className="text-sm text-[#525866]">Elegí las fechas en Informes y Cierres para preparar el PDF.</p>}
                {archiveError && <div role="alert" className="space-y-1 text-sm text-red-700">
                    <p>{archiveError}</p>
                    {archiveError.includes('Drive') && <Link to="/settings#google-drive" state={{ returnTo: driveReturn }}
                        className="font-bold underline" onClick={(event) => {
                            try {
                                window.sessionStorage.setItem(storageKey, JSON.stringify({ draft, state, reportId, standaloneName }));
                            } catch {
                                event.preventDefault();
                                setArchiveError('No se pudo conservar el borrador. Abrí Configuración en otra pestaña para conectar Drive.');
                            }
                        }}>Configurar Google Drive</Link>}
                </div>}
                {archiveUrl && <p role="status" className="text-sm text-green-800">
                    {company ? 'Cierre guardado en Drive y agregado al historial. ' : budget ? 'Presupuesto guardado en Drive. ' : 'Informe técnico guardado en Drive. '}
                    <a href={archiveUrl} target="_blank" rel="noreferrer" className="font-bold underline">Abrir PDF</a>
                </p>}
                {currentBudget && !archiveUrl && <div className="flex flex-wrap items-center gap-3">
                    <a href={currentBudget.record.url} target="_blank" rel="noreferrer" className="text-sm font-semibold underline">Abrir presupuesto guardado</a>
                    <button type="button" className={button} disabled={archiving} onClick={() => {
                        prefilled.current = true;
                        setDraft(currentBudget.draft);
                    }}>Cargar datos del presupuesto guardado</button>
                </div>}
                {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
                {budget && selectedWork && <Link to={'/documents/technical-report' + workQuery}
                    state={{ budgetDraft: draft, returnWorkId, client: draft.client, detail: draft.detail, reportText: 'REFERENCIA: Presupuesto ' + draft.number }}
                    className="inline-flex min-h-11 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-bold">
                    Preparar informe técnico PDF
                </Link>}
                {!company && <div className="flex flex-wrap items-end gap-2 border-b border-[#E5E7EB] pb-4">
                    <label className={label + ' min-w-0 flex-1'}><span id="document-work-label">Trabajo</span>
                        <select aria-labelledby="document-work-label" className={input} value={workId} disabled={technical || saving || archiving} onChange={(event) => chooseWork(event.target.value)}>
                            <option value="">Documento sin vincular a una obra</option>
                            {works.map((work) => <option key={work.id} value={work.id}>{[work.name, work.address].filter(Boolean).join(' · ')}</option>)}
                        </select>
                    </label>
                    <button type="button" className={button + ' disabled:opacity-50'} disabled={!selectedWork || saving} onClick={() => loadWork(selectedWork)}>Usar datos de la obra</button>
                    {budget && items.some((item) => item.workId === workId) && <button type="button" className={button} onClick={loadItems}>
                        Usar ítems ya registrados
                    </button>}
                </div>}
                {budget && !workId && <label className={label}>Nombre de la obra
                    <input className={input} value={standaloneName} maxLength={200} disabled={archiving}
                        onChange={(event) => setStandaloneName(event.target.value)} />
                </label>}
                <div className="grid gap-3 sm:grid-cols-2">
                    {([
                        ['number', 'Número'], ['date', 'Fecha de emisión'], ['client', 'Cliente'], ['detail', 'Detalle / Dirección'],
                    ] as const).map(([key, title]) => (
                        <label key={key} className={label}>{title}
                            <input className={input} type={key === 'date' ? 'date' : 'text'} value={draft[key]} readOnly={company}
                                onChange={(event) => setDraft({ ...draft, [key]: event.target.value })} />
                        </label>
                    ))}
                </div>
                <label className={label}>{budget ? 'Objeto del presupuesto' : 'Texto del informe'}
                    <textarea className={input} rows={budget ? 3 : 12} value={draft.description} readOnly={company}
                        onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
                </label>
                {budget && <>
                    <h2 className="font-bold">Alcance de los trabajos</h2>
                    {draft.sections.map((section, index) => (
                        <fieldset key={index} className="space-y-2 rounded-lg border border-[#E5E7EB] p-3">
                            <legend className="px-1 text-sm font-bold">Etapa {index + 1}</legend>
                            <label className={label}>Título<input className={input} value={section.title}
                                onChange={(event) => updateSection(index, 'title', event.target.value)} /></label>
                            <label className={label}>Detalle, un ítem por línea<textarea className={input} rows={3} value={section.content}
                                onChange={(event) => updateSection(index, 'content', event.target.value)} /></label>
                            <button type="button" className={button} onClick={() => setDraft({ ...draft, sections: draft.sections.filter((_, i) => i !== index) })}>Quitar etapa</button>
                        </fieldset>
                    ))}
                    <button type="button" className={button} onClick={() => setDraft({ ...draft, sections: [...draft.sections, { title: '', content: '' }] })}>+ Agregar etapa</button>
                    <label className={label}>Aclaraciones técnicas<textarea className={input} rows={3} value={draft.notes}
                        onChange={(event) => setDraft({ ...draft, notes: event.target.value })} /></label>
                    <div className="grid gap-3 sm:grid-cols-2">
                        <label className={label}>Precio total<input className={input} value={draft.price} inputMode="decimal" disabled={saving || archiving}
                            onChange={(event) => setDraft({ ...draft, price: event.target.value })} /></label>
                        <label className={label}>Plazo estimado<input className={input} value={draft.deadline}
                            onChange={(event) => setDraft({ ...draft, deadline: event.target.value })} /></label>
                    </div>
                    <label className={label}>Forma de pago<textarea className={input} rows={3} value={draft.payment}
                        onChange={(event) => setDraft({ ...draft, payment: event.target.value })} /></label>
                </>}
                {!company && selectedWork && (
                    <form onSubmit={(event) => void saveAmounts(event)} aria-label="Importes de la obra" className="space-y-3 rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] p-4">
                        <h2 className="font-bold">Importes de la obra</h2>
                        <p className="text-sm text-[#525866]">{budget ? 'El precio total actualiza el presupuesto del trabajo. ' : ''}
                            Si recibiste un cobro nuevo, ingresalo acá para registrarlo en Caja MYD.</p>
                        <p className="text-sm">Ya cobrado en este trabajo <strong>{money(selectedWork.collectedAmount)}</strong></p>
                        <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-3">
                            <label className={label}>Importe cobrado ($)
                                <input className={input} type="number" min="0" step="0.01" placeholder="Opcional" value={received}
                                    onChange={(event) => setReceived(event.target.value)} />
                            </label>
                            {receivedAmount > 0 && <>
                                <label className={label}>Fecha del cobro
                                    <input className={input} type="date" name="date" defaultValue={todayInArgentina()} required />
                                </label>
                                <label className={label}>Medio de pago
                                    <select className={input} name="method" defaultValue="transfer">
                                        {Object.entries(workPaymentMethods).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                                    </select>
                                </label>
                            </>}
                        </fieldset>
                        {financeError && <p role="alert" className="text-sm text-red-700">{financeError}</p>}
                        {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
                        <div className="flex flex-wrap items-center gap-3">
                            <button className={button + ' disabled:opacity-50'} disabled={saving || archiving || (!budget && receivedAmount <= 0)}>
                                {saving ? 'Guardando…' : budget ? 'Guardar en la obra' : 'Guardar cobro'}
                            </button>
                            <Link to={'/works/' + encodeURIComponent(selectedWork.id) + '#cobros'} className="text-sm font-semibold hover:underline">Ver cobros de la obra</Link>
                        </div>
                    </form>
                )}
            </section>
            <section className="overflow-x-auto rounded-xl border border-[#E5E7EB] bg-[#555]" aria-label="Vista previa de impresión">
                <iframe ref={frame} src={'/plantillas/' + template + '.html'} title="Vista previa del PDF" onLoad={() => setReady(true)}
                    className="block h-[70vh] min-h-96 w-full min-w-[900px]" />
            </section>
        </div>
    );
};
