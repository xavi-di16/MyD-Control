import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Employee, PayrollRecord, WeeklyClosure, WeeklyJournal, Work } from '../../types';
import { deleteWeeklyJournal } from '../../services/firestore/attendanceService';
import { deletePayrollRecord, markPayrollPaid } from '../../services/firestore/employeesService';
import { displayDate, journalsAsPayrolls, money } from '../../utils/attendance';
import { LegacyPayrollForm } from './LegacyPayrollForm';

const pageLength = 8;
const button = 'inline-flex min-h-11 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold disabled:opacity-50';

export const EmployeeHistory = ({ employeeId, name, detailPath, employees, legacy, journals, closures, works }: {
    employeeId: string;
    name: string;
    detailPath: string;
    employees: Employee[];
    legacy: PayrollRecord[];
    journals: WeeklyJournal[];
    closures: WeeklyClosure[];
    works: Work[];
}) => {
    const [editingLegacy, setEditingLegacy] = useState<string>();
    const [limit, setLimit] = useState(pageLength);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);
    const closedWeeks = new Set(closures.map((closure) => closure.weekStart));
    const history = [
        ...legacy.filter((record) => record.employeeId === employeeId).map((record) => ({ record, journal: null })),
        ...journals.filter((journal) => journal.employeeId === employeeId).flatMap((journal) =>
            journalsAsPayrolls([journal]).map((record) => ({ record, journal }))
        ),
    ].sort((a, b) => b.record.weekStart.localeCompare(a.record.weekStart)
        || b.record.createdAt.localeCompare(a.record.createdAt) || b.record.id.localeCompare(a.record.id));

    const save = async (action: () => Promise<void>) => {
        if (busy.current) return;
        busy.current = true;
        setSaving(true);
        setError('');
        try {
            await action();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo actualizar la liquidación.');
        } finally {
            busy.current = false;
            setSaving(false);
        }
    };

    const remove = (record: PayrollRecord, journal: WeeklyJournal | null) => {
        const period = displayDate(record.weekStart) + ' al ' + displayDate(record.weekEnd);
        const consequence = journal
            ? ' Se borrarán sus asistencias de esa semana y se anularán en Caja MYD los adelantos y pagos vinculados.'
            : ' Los movimientos cargados manualmente en Caja MYD se gestionan desde Caja.';
        if (!window.confirm('¿Eliminar la liquidación de ' + name + ' del ' + period + '?' + consequence)) return;
        void save(() => journal ? deleteWeeklyJournal(journal) : deletePayrollRecord(record));
    };

    return (
        <section className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6" aria-labelledby="employee-history-heading">
            <h2 id="employee-history-heading" className="text-lg font-bold">Historial de liquidaciones</h2>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {!history.length && <p className="text-sm text-[#525866]">Todavía no hay liquidaciones de {name}.</p>}
            <ul className="divide-y divide-[#E5E7EB]">
                {history.slice(0, limit).map(({ record, journal }) => {
                    const pending = Math.max(0, record.totalLiquidated - record.paidAmount);
                    const state = !journal ? 'Liquidación manual' : closedWeeks.has(record.weekStart) ? 'Semana cerrada' : 'Semana abierta';
                    const editing = !journal && editingLegacy === record.id;
                    return (
                        <li key={(journal ? 'weekly:' : 'manual:') + record.id} className="space-y-2 py-3 text-sm">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                    <p className="font-bold">{displayDate(record.weekStart)} al {displayDate(record.weekEnd)}</p>
                                    <p className="text-xs text-[#525866]">{state} · {record.daysWorked.toLocaleString('es-AR')} jorn.</p>
                                </div>
                                <div>
                                    <p>Neto {money(record.totalLiquidated)} · Pagado {money(record.paidAmount)}</p>
                                    <p className="font-bold">Saldo {money(pending)}</p>
                                </div>
                            </div>
                            {editing ? <LegacyPayrollForm record={record} employees={employees} works={works}
                                legacy={legacy} journals={journals} onClose={() => setEditingLegacy(undefined)} /> :
                                <div className="flex flex-wrap gap-2">
                                    {journal ? <Link className={button} to={detailPath + '?week=' + journal.weekStart}>Editar liquidación</Link> :
                                        <button type="button" className={button} disabled={saving} onClick={() => setEditingLegacy(record.id)}>
                                            Editar liquidación
                                        </button>}
                                    {!journal && pending > 0 && <button type="button" disabled={saving} className={button}
                                        onClick={() => void save(() => markPayrollPaid(record.id, record.totalLiquidated))}>
                                        Saldar pago
                                    </button>}
                                    <button type="button" className={button + ' text-red-700'} disabled={saving} onClick={() => remove(record, journal)}>
                                        Eliminar liquidación
                                    </button>
                                </div>}
                        </li>
                    );
                })}
            </ul>
            {history.length > limit && <button type="button" className={button} onClick={() => setLimit((value) => value + pageLength)}>
                Ver más liquidaciones
            </button>}
        </section>
    );
};
