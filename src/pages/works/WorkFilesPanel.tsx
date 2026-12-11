import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { Link } from 'react-router-dom';
import type { ArchivedBudget, ArchivedDocument } from '../../services/drive/archiveTypes';
import { driveAction } from '../../services/drive/driveService';
import { encodeWorkFile, fileAction, filePreview } from '../../services/works/workFiles';
import { fileCategoryLabel, fileStatuses, workFilePhases, type FileCategory, type WorkFile } from '../../services/works/workFileTypes';
import { displayDate } from '../../utils/attendance';

const card = 'space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4';
const control = 'min-h-11 rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] px-3 text-sm';
const button = 'inline-flex min-h-10 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold disabled:opacity-50';
const primary = button + ' bg-[#F5C518] text-[#171717]';

type Preview = { id: string; name: string; mime: string; kind?: 'budget' | 'technical' };
function PreviewFile({ user, file, close }: { user: User; file: Preview; close: () => void }) {
    const [url, setUrl] = useState('');
    const [error, setError] = useState('');
    const dialog = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const request = new AbortController();
        let objectUrl = '';
        dialog.current?.showModal();
        void filePreview(user, file.id, file.kind, request.signal).then((blob) => {
            if (request.signal.aborted) return;
            objectUrl = URL.createObjectURL(blob);
            setUrl(objectUrl);
        }).catch((failure: Error) => {
            if (!request.signal.aborted) setError(failure.message);
        });
        return () => {
            request.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [user, file.id, file.kind]);
    return <dialog ref={dialog} onCancel={close} aria-label={'Vista previa de ' + file.name}
        className="m-auto max-h-[90vh] w-[min(94vw,60rem)] space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 text-[#171717] backdrop:bg-black/60">
        <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="min-w-0 break-all font-bold">{file.name}</h3>
            <button type="button" className={button} onClick={close}>Cerrar vista previa</button>
        </header>
        {error ? <p role="alert" className="text-red-700">{error}</p> : !url ? <p role="status">Cargando vista previa…</p>
            : <>
                {file.mime.startsWith('image/') ? <img src={url} alt={file.name} className="mx-auto max-h-[60vh] max-w-full object-contain" />
                    : <iframe title={file.name} src={url} className="h-[62vh] w-full bg-[#F5F6F8]" />}
                <a href={url} download={file.name} className={button}>Descargar archivo</a>
            </>}
    </dialog>;
}

export function SendWorkFile({ user, taskId, workId, onSent }: { user: User; taskId?: string; workId?: string; onSent: () => void }) {
    const [open, setOpen] = useState(false);
    const [category, setCategory] = useState<FileCategory>('document');
    const [file, setFile] = useState<File>();
    const [status, setStatus] = useState<{ error?: boolean; text: string }>();
    const [busy, setBusy] = useState(false);
    const attempt = useRef<{ file: File; category: FileCategory; id: string } | undefined>(undefined);
    const saving = useRef(false);

    const send = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!file || saving.current) return;
        saving.current = true;
        setBusy(true);
        setStatus(undefined);
        try {
            const last = attempt.current;
            const id = last?.file === file && last.category === category ? last.id : crypto.randomUUID();
            attempt.current = { file, category, id };
            await fileAction(user, 'submit', { id, taskId, workId, category, name: file.name, bytes: await encodeWorkFile(file) });
            setFile(undefined);
            setOpen(false);
            setStatus({ text: 'Archivo enviado. Quedó pendiente de revisión.' });
            onSent();
        } catch (error) {
            setStatus({ error: true, text: error instanceof Error ? error.message : 'No pudimos enviar el archivo.' });
        } finally {
            saving.current = false;
            setBusy(false);
        }
    };

    return <div className="space-y-2">
        <button type="button" className={button} aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)}>Enviar archivo</button>
        {open && <form onSubmit={send} className="space-y-2">
            <fieldset disabled={busy} className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-semibold">Tipo de archivo
                    <select className={control} value={category} onChange={(event) => setCategory(event.target.value as FileCategory)}>
                        <option value="document">Documento o comprobante</option>
                        {Object.entries(workFilePhases).map(([key, label]) => <option key={key} value={key}>Foto · {label}</option>)}
                    </select>
                </label>
                <label className="grid min-w-0 gap-1 text-sm font-semibold">Elegir foto o PDF
                    <input type="file" className={control + ' w-full py-2'} required
                        accept={category === 'document' ? 'image/jpeg,image/png,image/webp,application/pdf' : 'image/jpeg,image/png,image/webp'}
                        onChange={(event) => setFile(event.target.files?.[0])} />
                </label>
                <p className="text-xs text-[#525866]">Hasta 3 MB. Las fotos de facturas y comprobantes van en Documentos.</p>
                <button className={primary + ' justify-center'} type="submit">{busy ? 'Enviando…' : 'Enviar a revisión'}</button>
            </fieldset>
        </form>}
        {status && <p role={status.error ? 'alert' : 'status'} className={'text-sm ' + (status.error ? 'text-red-700' : 'text-green-800')}>{status.text}</p>}
    </div>;
}

export function WorkFileList({ user, workId, review = false, refreshKey = 0 }: { user: User; workId?: string; review?: boolean; refreshKey?: number }) {
    const [rows, setRows] = useState<WorkFile[]>();
    const [preview, setPreview] = useState<Preview>();
    const [error, setError] = useState('');
    const [count, reload] = useState(0);
    const [busy, setBusy] = useState('');
    const [rejecting, setRejecting] = useState('');
    const [reason, setReason] = useState('');
    const [showHistory, setShowHistory] = useState(false);
    const operation = useRef(false);
    useEffect(() => {
        const request = new AbortController();
        void fileAction(user, 'list', { workId }, request.signal).then((result) => {
            if (!request.signal.aborted) setRows(result.files ?? []);
        }).catch((failure: Error) => {
            if (!request.signal.aborted) setError(failure.message);
        });
        return () => request.abort();
    }, [user, workId, count, refreshKey]);

    const change = async (id: string, action: 'approve' | 'reject') => {
        if (operation.current) return;
        operation.current = true;
        setBusy(id);
        setError('');
        try {
            await fileAction(user, action, { id, reason });
            setRejecting('');
            setReason('');
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos revisar el archivo.');
        } finally {
            setBusy('');
            operation.current = false;
            reload((n) => n + 1);
        }
    };

    const shown = (rows ?? []).filter((row) => !review || showHistory || row.status === 'pending' || row.status === 'approved');
    const groups = workId ? (['arrival', 'progress', 'done', 'document'] as const).map((id) => ({
        label: fileCategoryLabel(id), rows: shown.filter(({ category }) => category === id),
    })) : [{ label: '', rows: shown }];
    return <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
            <button type="button" className={button} onClick={() => { setError(''); reload((n) => n + 1); }}>Actualizar archivos</button>
            {review && <button type="button" className={button} aria-pressed={showHistory} onClick={() => setShowHistory(!showHistory)}>Incluir revisados</button>}
        </div>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!rows && !error && <p role="status" className="text-sm">Cargando archivos…</p>}
        {rows && !shown.length && <p className="text-sm text-[#525866]">{review ? 'No hay archivos pendientes de revisión o subida.' : 'Todavía no hay envíos.'}</p>}
        {groups.filter((group) => group.rows.length).map((group) => <section key={group.label} className="space-y-2">
            {group.label && <h3 className="font-bold">{group.label}</h3>}
            <ul className="divide-y divide-[#E5E7EB]">
                {group.rows.map((row) => <li key={row.id} className="space-y-2 py-3">
                    <p className="break-all font-semibold">{row.name}</p>
                    <p className="text-sm text-[#525866]">{[!workId && row.workName, row.sender, displayDate(row.uploadedAt.slice(0, 10)), !group.label && fileCategoryLabel(row.category), fileStatuses[row.status]].filter(Boolean).join(' · ')}</p>
                    {row.reason && <p className="text-sm text-red-700">Motivo del rechazo · {row.reason}</p>}
                    <div className="flex flex-wrap gap-2">
                        <button className={button} type="button" onClick={() => setPreview(row)}>Previsualizar</button>
                        {row.url && <a className={button} href={row.url} target="_blank" rel="noreferrer">Abrir en Drive</a>}
                        {review && (row.status === 'pending' || row.status === 'approved') &&
                            <button className={primary} type="button" disabled={!!busy} onClick={() => void change(row.id, 'approve')}>
                                {busy === row.id ? 'Guardando…' : row.status === 'approved' ? 'Reintentar Drive' : 'Aprobar y guardar en Drive'}
                            </button>}
                        {review && row.status === 'pending' && <button className={button} type="button" disabled={!!busy}
                            onClick={() => { setRejecting(row.id); setReason(''); }}>Rechazar</button>}
                    </div>
                    {rejecting === row.id && row.status === 'pending' && <form className="flex flex-wrap items-end gap-2"
                        onSubmit={(event) => { event.preventDefault(); void change(row.id, 'reject'); }}>
                        <label className="grid min-w-0 grow gap-1 text-sm">Motivo del rechazo
                            <input required maxLength={500} value={reason} className={control} onChange={(event) => setReason(event.target.value)} />
                        </label>
                        <button className={button} type="submit" disabled={!!busy}>Confirmar rechazo</button>
                        <button className={button} type="button" onClick={() => setRejecting('')}>Cancelar</button>
                    </form>}
                </li>)}
            </ul>
        </section>)}
        {preview && <PreviewFile user={user} file={preview} close={() => setPreview(undefined)} />}
    </div>;
}

export function WorkFilesPanel({ user, workId }: { user: User; workId: string }) {
    const [budget, setBudget] = useState<ArchivedBudget | null>();
    const [technical, setTechnical] = useState<ArchivedDocument[]>([]);
    const [available, setAvailable] = useState<ArchivedDocument[]>([]);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [reportId, setReportId] = useState('');
    const [busy, setBusy] = useState(false);
    const [upload, setUpload] = useState(0);
    const [preview, setPreview] = useState<Preview>();
    const applyResult = (result: Awaited<ReturnType<typeof driveAction>>) => {
        setBudget(result.budget ?? null);
        setTechnical(result.technical ?? []);
        setAvailable(result.available ?? []);
    };
    useEffect(() => {
        const request = new AbortController();
        void driveAction(user, 'work-documents', { workId }, request.signal).then((result) => {
            if (!request.signal.aborted) applyResult(result);
        }).catch((failure: Error) => { if (!request.signal.aborted) setError(failure.message); });
        return () => request.abort();
    }, [user, workId]);

    const organize = async (id?: string) => {
        setBusy(true); setError(''); setNotice('');
        try {
            applyResult(await driveAction(user, 'organize-work-documents', { workId, reportId: id }));
            setReportId('');
            setNotice(id ? 'Informe vinculado al trabajo.' : 'Archivos organizados en Drive.');
        } catch (failure) {
            setError(failure instanceof Error ? failure.message : 'No pudimos organizar los archivos.');
        } finally { setBusy(false); }
    };

    const pdfs = [...(budget ? [{ ...budget, id: workId, kind: 'budget' as const }] : []),
        ...technical.map((row) => ({ ...row, kind: 'technical' as const }))];
    return <div className="space-y-3">
        <section className={card}>
            <h2 className="font-bold">Presupuesto e informe</h2>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {notice && <p role="status" className="text-sm text-green-800">{notice}</p>}
            {budget === undefined && !error && <p role="status">Cargando documentos…</p>}
            <ul className="divide-y divide-[#E5E7EB]">
                {pdfs.map((row) => <li key={row.kind + '/' + row.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 grow break-all text-sm font-semibold">{row.name}</span>
                    <button type="button" className={button} onClick={() => setPreview({ ...row, mime: 'application/pdf' })}>Previsualizar</button>
                    <a className={button} href={row.url} target="_blank" rel="noreferrer">Abrir en Drive</a>
                </li>)}
            </ul>
            <div className="flex flex-wrap gap-2">
                <Link to={'/documents/budget?work=' + encodeURIComponent(workId)} className={button} state={{ returnWorkId: workId, returnFiles: true, editSavedBudget: !!budget }}>
                    {budget ? 'Editar presupuesto' : 'Preparar presupuesto'}
                </Link>
                <Link to={'/documents/technical-report?work=' + encodeURIComponent(workId)} className={button} state={{ returnWorkId: workId, returnFiles: true }}>Nuevo informe</Link>
                {!!pdfs.length && <button type="button" className={button} disabled={busy} onClick={() => void organize()}>Organizar PDF en Drive</button>}
            </div>
            {!!available.length && <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
                event.preventDefault(); if (reportId) void organize(reportId);
            }}>
                <label className="grid gap-1 text-sm font-semibold">Informe existente
                    <select className={control} value={reportId} required onChange={(event) => setReportId(event.target.value)}>
                        <option value="">Elegí un informe sin vínculo</option>
                        {available.map((row) => <option key={row.id} value={row.id}>{row.name} · {row.client} · {displayDate(row.createdAt.slice(0, 10))}</option>)}
                    </select>
                </label>
                <button className={button} disabled={busy} type="submit">Vincular informe al trabajo</button>
            </form>}
        </section>
        <section className={card}>
            <h2 className="font-bold">Registro de trabajo y documentos</h2>
            <SendWorkFile user={user} workId={workId} onSent={() => setUpload((n) => n + 1)} />
            <WorkFileList user={user} workId={workId} refreshKey={upload} />
        </section>
        {preview && <PreviewFile user={user} file={preview} close={() => setPreview(undefined)} />}
    </div>;
}
