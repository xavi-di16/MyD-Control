import { financeDateLabel, trendPoints, type FinanceChartsData } from '../utils/financeCharts';
import { money } from '../utils/attendance';

const card = 'min-w-0 space-y-2 rounded-xl border border-[#E5E7EB] bg-white p-4';

function Bars({ heading, rows }: { heading: string; rows: { name: string; amount: number }[] }) {
    const max = Math.max(1, ...rows.map(({ amount }) => amount));
    return <section className={card} aria-label={heading}>
        <h3 className="font-bold">{heading}</h3>
        {rows.length ? <ul className="space-y-2">
            {rows.map(({ name, amount }) => <li key={name} className="space-y-1">
                <div className="flex justify-between gap-2 text-sm"><span>{name}</span><strong className="text-right">{money(amount)}</strong></div>
                <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-[#E5E7EB]">
                    <div className="h-full rounded-full bg-[#F5C518]" style={{ width: amount / max * 100 + '%' }} />
                </div>
            </li>)}
        </ul> : <p className="text-sm text-[#525866]">Sin egresos en el período.</p>}
    </section>;
}

export function FinancialCharts({ data }: { data: FinanceChartsData }) {
    const points = trendPoints(data.trend);
    return <div className="grid gap-3 md:grid-cols-2">
        <Bars heading="Ingresos y egresos" rows={[{ name: 'Ingresos', amount: data.income }, { name: 'Egresos', amount: data.expenses }]} />
        <Bars heading="Gastos por rubro" rows={data.byCategory} />
        <section className={card + ' md:col-span-2'}>
            <h3 className="font-bold">Evolución del saldo</h3>
            <div className="flex flex-wrap justify-between gap-2 text-sm">
                <span>Saldo anterior <strong>{money(data.opening)}</strong></span>
                {!!data.transfers && <span>Transferencias netas <strong>{money(data.transfers)}</strong></span>}
                <span>Saldo al cierre <strong>{money(data.balance)}</strong></span>
            </div>
            <svg role="img" aria-label="Línea de saldo por período" viewBox="0 0 300 86" preserveAspectRatio="none"
                className="h-28 w-full rounded-md bg-[#F5F6F8] md:h-36">
                <path d="M8 79H292" fill="none" stroke="currentColor" opacity=".3" strokeWidth=".6" />
                <polyline points={points.map(({ x, y }) => x + ',' + y).join(' ')} fill="none"
                    stroke="#e4ae00" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
                {points.map(({ x, y }, index) => <circle key={data.trend[index].date} cx={x} cy={y} r="2" fill="#e4ae00">
                    <title>{financeDateLabel(data.trend[index].date)} · {money(data.trend[index].amount)}</title>
                </circle>)}
            </svg>
            <details className="text-sm">
                <summary className="cursor-pointer font-semibold">Ver saldos exactos</summary>
                <dl className="grid gap-1 pt-2 sm:grid-cols-2 lg:grid-cols-3">
                    {data.trend.map(({ date, amount }) => <div key={date} className="flex justify-between gap-2 border-b border-[#E5E7EB]">
                        <dt>{financeDateLabel(date)}</dt><dd className="font-semibold">{money(amount)}</dd>
                    </div>)}
                </dl>
            </details>
        </section>
    </div>;
}
