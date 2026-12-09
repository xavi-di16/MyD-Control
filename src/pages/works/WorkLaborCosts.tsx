import { useState } from 'react';
import type { Movement, Work } from '../../types';
import { movementCategory } from '../../utils/financeCatalog';
import { addDays, displayDate, journalLabor, money } from '../../utils/attendance';

export const WorkLaborCosts = ({ labor, totalRecordedCost, agreedBudget, linkedCosts, totalLinked, works }: {
    labor: ReturnType<typeof journalLabor>; totalRecordedCost: number; agreedBudget: number;
    linkedCosts: Movement[]; totalLinked: number; works: Work[];
}) => {
    const [selectedWeek, setSelectedWeek] = useState('');
    const weeks = [...new Set(labor.map((day) => day.weekStart))].sort().reverse();
    const currentWeek = weeks.includes(selectedWeek) ? selectedWeek : weeks[0];
    const weekLabor = labor.filter((day) => day.weekStart === currentWeek)
        .sort((a, b) => a.date.localeCompare(b.date) || a.employeeName.localeCompare(b.employeeName));
    const staffCost = labor.reduce((sum, day) => sum + (day.isOwner ? 0 : day.amount), 0);
    const ownerCost = labor.reduce((sum, day) => sum + (day.isOwner ? day.amount : 0), 0);
    const result = agreedBudget - totalRecordedCost;
    const margin = agreedBudget > 0 ? result / agreedBudget : undefined;
    const names = new Map(works.map((work) => [work.id, work.name]));

    return (
        <section className="space-y-3 border-t border-[#E5E7EB] pt-3" aria-label="Costos laborales de la obra">
            <h4 className="font-bold">Costos laborales y resultado de la obra</h4>
            <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {([
                    ['Jornales de empleados', staffCost],
                    ['Trabajo del propietario', ownerCost],
                    ['Gastos imputados desde Caja MYD', totalLinked],
                    ['Costo registrado total', totalRecordedCost],
                    ['Resultado estimado', result],
                ] as const).map(([label, amount]) => (
                    <div className="rounded-lg bg-[#F5F6F8] p-2" key={label}>
                        <dt className="text-xs text-[#717784]">{label}</dt>
                        <dd className="font-bold">{money(amount)}</dd>
                    </div>
                ))}
            </dl>
            <p className="text-xs text-[#717784]">Resultado sobre el presupuesto acordado.
                {margin !== undefined && ' Margen estimado ' + margin.toLocaleString('es-AR', { style: 'percent', maximumFractionDigits: 1 }) + '.'}
                {' '}Incluye insumos anteriores, gastos imputados y jornales por asistencia.</p>
            {linkedCosts.length > 0 && <details className="rounded-lg border border-[#E5E7EB] p-3">
                <summary className="cursor-pointer text-sm font-semibold">Ver gastos imputados desde Caja MYD</summary>
                <ul className="divide-y divide-[#E5E7EB] text-sm">
                    {linkedCosts.map((row) => {
                        const category = movementCategory(row);
                        return <li key={row.id} className="flex flex-wrap justify-between gap-2 py-2">
                            <span>{displayDate(row.date)} · {names.get(row.workId ?? '')} · {row.description || category.label}</span>
                            <strong>{money(row.amount)}</strong>
                        </li>;
                    })}
                </ul>
            </details>}
            {currentWeek && (
                <details className="rounded-lg border border-[#E5E7EB] p-3">
                    <summary className="cursor-pointer text-sm font-semibold">Detalle diario de personal</summary>
                    <label className="my-2 flex flex-wrap items-center gap-2 text-sm">
                        Semana
                        <select value={currentWeek} onChange={(e) => setSelectedWeek(e.target.value)}
                            className="min-h-11 rounded-lg border border-[#E5E7EB] bg-white px-2">
                            {weeks.map((week) => <option key={week} value={week}>{displayDate(week)} al {displayDate(addDays(week, 6))}</option>)}
                        </select>
                    </label>
                    <ul className="divide-y divide-[#E5E7EB] text-sm">
                        {weekLabor.map((day) => (
                            <li key={day.date + '_' + day.employeeId} className="flex flex-wrap justify-between gap-1 py-2">
                                <span>{displayDate(day.date)} · {day.employeeName}{day.isOwner && ' · Propietario'}</span>
                                <strong>{day.days.toLocaleString('es-AR')} jorn. · {money(day.amount)}</strong>
                            </li>
                        ))}
                    </ul>
                    <p className="border-t border-[#E5E7EB] pt-2 text-sm font-bold">Total laboral de la semana {money(weekLabor.reduce((sum, day) => sum + day.amount, 0))}</p>
                </details>
            )}
        </section>
    );
};
