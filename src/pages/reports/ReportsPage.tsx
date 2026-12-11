import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { addDays, mondayOf, money, todayInArgentina } from '../../utils/attendance';
import { summaryPeriodLabel, summaryReportText } from '../../utils/companySummary';
import { driveAction } from '../../services/drive/driveService';
import type { ArchivedReport } from '../../services/drive/archiveTypes';
import type { WeeklySummary } from '../../utils/weeklySummary';
import { sendTasksSummaryEmail } from '../../services/email/emailService';
import { FinancialCharts } from '../../components/FinancialCharts';

const panel = 'space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6';
const button = 'inline-flex min-h-11 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold disabled:opacity-50';
const input = 'min-h-11 rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] px-3 text-sm';

export function ReportsPage() {
    const { user } = useAuth();
    const [start, setStart] = useState(() => mondayOf(todayInArgentina()));
    const [end, setEnd] = useState(todayInArgentina);
    const [observations, setObservations] = useState('');
    const [snapshot, setSnapshot] = useState<{ summary: WeeklySummary; digest: string }>();
    const [loadError, setLoadError] = useState<{ period: string; message: string }>();
    const [reload, setReload] = useState(0);
    const [history, setHistory] = useState<ArchivedReport[]>();
    const [historyError, setHistoryError] = useState('');
    const [sending, setSending] = useState(false);
    const [emailStatus, setEmailStatus] = useState<{ error?: boolean; message: string }>();

    const valid = !!start && !!end && start <= end;
    const periodKey = start + '/' + end;
    const weekly = snapshot?.summary.period.start === start && snapshot?.summary.period.end === end ? snapshot : undefined;

    useEffect(() => {
        if (!user || !valid) return;
        const request = new AbortController();
        void driveAction(user, 'weekly-summary', { period: { start, end } }, request.signal).then((result) => {
            if (request.signal.aborted) return;
            if (!result.summary || !result.digest) throw new Error('No pudimos confirmar los valores del cierre.');
            setSnapshot({ summary: result.summary, digest: result.digest });
            setLoadError(undefined);
        }).catch((error: Error) => {
            if (!request.signal.aborted) {
                setSnapshot(undefined);
                setLoadError({ period: start + '/' + end, message: error.message });
            }
        });
        return () => request.abort();
    }, [user, start, end, valid, reload]);

    useEffect(() => {
        if (!user) return;
        const request = new AbortController();
        void driveAction(user, 'history', {}, request.signal).then((result) => {
            if (!request.signal.aborted) setHistory(result.history ?? []);
        }).catch((error: Error) => { if (!request.signal.aborted) setHistoryError(error.message); });
        return () => request.abort();
    }, [user]);

    const send = async () => {
        if (!user?.email || !valid || sending) return;
        setSending(true); setEmailStatus(undefined);
        try {
            const result = await sendTasksSummaryEmail(user, { start, end });
            setEmailStatus({ message: result.message });
        } catch (error) {
            setEmailStatus({ error: true, message: error instanceof Error ? error.message : 'No pudimos enviar el resumen.' });
        } finally { setSending(false); }
    };

    return <div className="space-y-4">
        <header className={panel + ' flex flex-wrap items-center justify-between gap-3'}>
            <div>
                <h1 className="text-2xl font-bold">Informes y Cierres Semanales</h1>
                <p className="text-sm text-[#525866]">Balance, costos y pendientes de Caja MYD.</p>
            </div>
            <div className="flex flex-wrap gap-2">
                {weekly && <Link to="/reports/document" className={button + ' bg-[#F5C518] text-[#171717]'}
                    state={{ period: { start, end }, weekly: weekly.summary, digest: weekly.digest, observations,
                        reportText: summaryReportText(weekly.summary, observations) }}>Preparar cierre de empresa PDF</Link>}
                <button type="button" className={button} onClick={() => void send()} disabled={!valid || sending || !user?.email}>
                    {sending ? 'Enviando…' : 'Enviar Resumen por Email'}
                </button>
            </div>
        </header>
        {emailStatus && <p role={emailStatus.error ? 'alert' : 'status'} className={emailStatus.error ? 'text-red-700' : 'text-green-800'}>{emailStatus.message}</p>}
        <section className={panel} aria-label="Período y observaciones del cierre">
            <h2 className="font-bold">Período de cierre</h2>
            <div className="flex flex-wrap items-end gap-2">
                <label className="grid gap-1 text-sm font-semibold">Fecha desde
                    <input type="date" value={start} max={end} className={input} onChange={(event) => setStart(event.target.value)} /></label>
                <label className="grid gap-1 text-sm font-semibold">Fecha hasta
                    <input type="date" value={end} min={start} className={input} onChange={(event) => setEnd(event.target.value)} /></label>
                <button type="button" className={button} onClick={() => {
                    const last = addDays(mondayOf(todayInArgentina()), -1);
                    setStart(mondayOf(last)); setEnd(last);
                }}>Semana anterior</button>
                <button type="button" className={button} disabled={!valid} onClick={() => {
                    setSnapshot(undefined); setLoadError(undefined); setReload((n) => n + 1);
                }}>Actualizar cierre</button>
            </div>
            <label className="grid gap-1 text-sm font-semibold">Observaciones
                <textarea rows={3} className={input + ' py-2'} value={observations} maxLength={10000}
                    onChange={(event) => setObservations(event.target.value)} />
            </label>
        </section>
        {!valid ? <p role="alert" className="text-sm text-red-700">Elegí un período válido.</p>
            : loadError?.period === periodKey ? <p role="alert" className="text-sm text-red-700">{loadError.message}</p>
            : !weekly ? <p role="status">Cargando cierre…</p>
            : <WeeklyDetails summary={weekly.summary} />}
        <section className={panel} aria-labelledby="report-history-heading">
            <h2 id="report-history-heading" className="font-bold">Historial de avances</h2>
            {historyError && <p role="alert" className="text-sm text-red-700">{historyError}</p>}
            {!history && !historyError && <p role="status" className="text-sm">Cargando el historial…</p>}
            {history?.length === 0 && <p className="text-sm text-[#525866]">Los cierres guardados en Drive aparecen acá.</p>}
            {!!history?.length && <ul className="divide-y divide-[#E5E7EB]">
                {history.map((report) => <li key={report.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="text-sm"><p className="font-semibold">{summaryPeriodLabel(report.period)}</p>
                        <p className="text-[#525866]">{report.completed} completadas · {report.pending} pendientes · Balance {money(report.balance)}</p></div>
                    <a href={report.url} target="_blank" rel="noreferrer" className={button}>Abrir PDF</a>
                </li>)}
            </ul>}
        </section>
    </div>;
}

function WeeklyDetails({ summary }: { summary: WeeklySummary }) {
    return <>
        <section className={panel}>
            <h2 className="font-bold">Caja MYD · {summaryPeriodLabel(summary.period)}</h2>
            <dl className="grid gap-2 sm:grid-cols-3">
                {([
                    ['Resultado del período', summary.net], ['Saldo al cierre', summary.balance],
                    ['Total pendiente de cobro', summary.receivable], ['Jornales pendientes', summary.payrollPayable],
                    ['Compras pendientes', summary.purchasePayable],
                ] as const).map(([label, value]) => <div key={label} className="rounded-lg bg-[#F5F6F8] p-3">
                    <dt className="text-xs text-[#525866]">{label}</dt><dd className="text-lg font-bold">{money(value)}</dd>
                </div>)}
            </dl>
            <p className="text-sm text-[#525866]">{summary.completed.length} tareas completadas · {summary.pending.length} pendientes</p>
        </section>
        <FinancialCharts data={summary.chart} />
        <div className="grid gap-3 lg:grid-cols-2">
            <section className={panel}><h2 className="font-bold">Obras y trabajos</h2>
                {!summary.works.length && <p className="text-sm">Sin trabajos registrados.</p>}
                <ul className="divide-y divide-[#E5E7EB]">{summary.works.map((row) => <li key={row.id} className="space-y-1 py-2 text-sm">
                    <Link to={'/works/' + encodeURIComponent(row.id)} className="font-semibold underline">{row.name}</Link>
                    <p>{[row.client, 'Presupuesto ' + money(row.budget), 'Cobrado ' + money(row.collected), 'Pendiente ' + money(row.pending)].filter(Boolean).join(' · ')}</p>
                </li>)}</ul>
            </section>
            <section className={panel}><h2 className="font-bold">Empleados y jornales</h2>
                {!summary.employees.length && <p className="text-sm">Sin jornales registrados o pendientes.</p>}
                <ul className="divide-y divide-[#E5E7EB]">{summary.employees.map((row) => <li key={row.id} className="space-y-1 py-2 text-sm">
                    <p className="font-semibold">{row.name}{row.owner && ' · Propietario'}</p>
                    <p>{row.days} jornadas · Costo {money(row.labor)} · Pendiente {money(row.pending)}</p>
                </li>)}</ul>
            </section>
            <section className={panel}><h2 className="font-bold">Compras pendientes</h2>
                {!summary.suppliers.length && <p className="text-sm">Sin compras pendientes.</p>}
                <ul className="divide-y divide-[#E5E7EB]">{summary.suppliers.map((row) => <li key={row.id} className="py-2 text-sm">
                    <p className="font-semibold">{row.name} · {money(row.pending)}</p><p>{row.description}</p>
                </li>)}</ul>
            </section>
        </div>
    </>;
}

export default ReportsPage;
