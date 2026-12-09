import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Movement, Work } from '../../types';
import { deleteMovement, saveWorkPayment, subscribeToMovements, workPaymentMethods } from '../../services/firestore/financeService';
import { displayDate, money, todayInArgentina } from '../../utils/attendance';

const button = 'min-h-11 rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold';
const input = 'min-h-11 min-w-0 rounded-lg border border-[#E5E7EB] bg-white p-2 text-base';
const paymentPrefix = 'work_payment_';

export const WorkPayments = ({ site, jobs, openHistory }: { site: Work; jobs: Work[]; openHistory: boolean }) => {
    const [payments, setPayments] = useState<Movement[]>([]);
    const [error, setError] = useState('');
    const [editing, setEditing] = useState<Movement | null>();
    const [deleting, setDeleting] = useState(false);
    const jobsById = new Map(jobs.map((job) => [job.id, job]));

    useEffect(() => subscribeToMovements(site.userId, setPayments, (err) => setError(err.message), { workPayments: true }), [site.userId]);

    const remove = async (payment: Movement) => {
        if (deleting || !window.confirm('¿Eliminar el cobro de ' + money(payment.amount) + ' de la obra y de Caja MYD?')) return;
        setError('');
        setDeleting(true);
        try {
            await deleteMovement(payment.id);
            setEditing(undefined);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo eliminar el cobro.');
        } finally {
            setDeleting(false);
        }
    };

    return (
        <section id="cobros" aria-label="Cobros de la obra" className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-bold">Cobros de la obra</h2>
                {editing === undefined && <button type="button" className={button + ' bg-[#F5C518]'} onClick={() => setEditing(null)}>+ Registrar cobro</button>}
            </div>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            {editing !== undefined && <PaymentForm key={editing?.id ?? 'new'} site={site} jobs={jobs} existing={editing}
                onClose={() => setEditing(undefined)} />}
            <details open={editing || openHistory ? true : undefined} className="border-t border-[#E5E7EB] pt-2">
                <summary className="cursor-pointer text-sm font-semibold">Historial de cobros registrados</summary>
                <ul className="mt-2 divide-y divide-[#E5E7EB]">
                    {payments.filter((payment) => payment.account === 'myd' && jobsById.has(payment.workId ?? '')).map((payment) => (
                        <li key={payment.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                            <div>
                                <strong>{money(payment.amount)}</strong>
                                <p className="text-xs text-[#525866]">{[
                                    displayDate(payment.date), workPaymentMethods[payment.paymentMethod === 'card' ? 'other' : payment.paymentMethod ?? 'other'],
                                    payment.paymentScope === 'job' ? jobsById.get(payment.workId ?? '')?.name : 'General de la obra',
                                    payment.description,
                                ].filter(Boolean).join(' · ')}</p>
                            </div>
                            <div className="flex gap-2">
                                <button type="button" className={button} disabled={deleting} onClick={() => setEditing(payment)}>Editar</button>
                                <button type="button" className={button + ' text-red-700'} disabled={deleting}
                                    onClick={() => void remove(payment)}>Eliminar</button>
                            </div>
                        </li>
                    ))}
                </ul>
                {!payments.some((payment) => jobsById.has(payment.workId ?? '')) &&
                    <p className="mt-2 text-sm text-[#525866]">Todavía no hay cobros registrados desde esta ficha.</p>}
            </details>
        </section>
    );
};

const PaymentForm = ({ site, jobs, existing, onClose }: { site: Work; jobs: Work[]; existing: Movement | null; onClose: () => void }) => {
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);
    const operation = useRef<{ id: string; createdAt: string }>(null);
    const busy = useRef(false);

    const save = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (busy.current) return;
        const data = new FormData(event.currentTarget);
        const job = String(data.get('job') ?? '');
        const amount = Number(data.get('amount'));
        const date = String(data.get('date') ?? '');
        const method = String(data.get('method')) as keyof typeof workPaymentMethods;
        const reference = String(data.get('reference') ?? '');
        if (job && !jobs.some((item) => item.id === job)) return;
        operation.current ??= existing
            ? { id: existing.id.slice(paymentPrefix.length), createdAt: existing.createdAt }
            : { id: crypto.randomUUID(), createdAt: new Date().toISOString() };
        busy.current = true;
        setSaving(true);
        setError('');
        try {
            await saveWorkPayment({
                ...operation.current, userId: site.userId, workId: job || site.id,
                paymentScope: job ? 'job' : 'site', paymentMethod: method, amount, date, reference,
            });
            onClose();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el cobro.');
        } finally {
            busy.current = false;
            setSaving(false);
        }
    };

    return (
        <form onSubmit={(event) => void save(event)} aria-label={existing ? 'Editar cobro' : 'Registrar cobro'} className="space-y-3 rounded-lg bg-[#F5F6F8] p-3">
            <fieldset disabled={saving} className="grid gap-2 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1 text-xs font-semibold">Importe recibido ($)
                    <input className={input} type="number" min="0.01" step="0.01" name="amount" defaultValue={existing?.amount} required />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold">Fecha del cobro
                    <input className={input} type="date" name="date" defaultValue={existing?.date ?? todayInArgentina()} required />
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold">Medio de pago
                    <select className={input} name="method" defaultValue={existing?.paymentMethod ?? 'transfer'}>
                        {Object.entries(workPaymentMethods).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                    </select>
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold"><span id="payment-job-label">Trabajo</span>
                    <select aria-labelledby="payment-job-label" className={input} name="job" defaultValue={existing?.paymentScope === 'job' ? existing.workId : ''}>
                        <option value="">General de la obra</option>
                        {jobs.map((job) => <option key={job.id} value={job.id}>{job.name}</option>)}
                    </select>
                </label>
                <label className="grid min-w-0 gap-1 text-xs font-semibold sm:col-span-2">Referencia (opcional)
                    <input className={input} name="reference" defaultValue={existing?.description} />
                </label>
            </fieldset>
            <p className="text-xs text-[#525866]">El ingreso se registra en Caja MYD al guardar.</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap gap-2">
                <button className={button + ' bg-[#F5C518]'} disabled={saving}>Guardar cobro</button>
                <button type="button" className={button} disabled={saving} onClick={onClose}>Cancelar</button>
            </div>
        </form>
    );
};
