// src/pages/finance/FinancePage.tsx
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { Movement, MovementType, AccountType, Work, PaymentMethod } from '../../types';
import {
    subscribeToMovements,
    createMovement,
    deleteMovement,
    updateMovement,
} from '../../services/firestore/financeService';
import { subscribeToWorks } from '../../services/firestore/worksService';
import { money, todayInArgentina } from '../../utils/attendance';
import { businessUnits, categoriesFor, movementCategory, paymentLabels } from '../../utils/financeCatalog';
import { cashPeriod, remainingPayable } from '../../utils/financeLedger';
import { FinanceTools } from './FinanceTools';
import { exportLedger } from './financeDownloads';
import { FinancialCharts } from '../../components/FinancialCharts';
import { financeCharts } from '../../utils/financeCharts';
import { financeAction } from '../../services/finance/financeActions';

const filterControl = 'min-h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] px-2 text-sm';
const filterLabel = 'grid gap-1 text-xs font-semibold';
const secondary = 'min-h-10 rounded-lg border border-[#E5E7EB] px-3 text-sm font-semibold disabled:opacity-50';

type FormFeedback = { kind: 'success' | 'error'; text: string; movementId?: string };
const cashName = (account: AccountType) => account === 'household' ? 'Caja Personal' : 'Caja MYD';

export const FinancePage = ({ account = 'myd' }: { account?: AccountType }) => {
    const personal = account === 'household';
    const initialCategory = categoriesFor(account)[0].id;
    const { user } = useAuth();
    const [movements, setMovements] = useState<Movement[]>([]);
    const [works, setWorks] = useState<Work[]>([]);
    const [ledgerError, setLedgerError] = useState('');
    const [loading, setLoading] = useState(true);
    const [editing, setEditing] = useState<string | null>(null);
    const [editingAccount, setEditingAccount] = useState(account);
    const [pending, setPending] = useState<'save' | 'delete' | null>(null);
    const [feedback, setFeedback] = useState<FormFeedback>();
    const activeOperation = useRef(false);
    const form = useRef<HTMLFormElement>(null);

    const [type, setType] = useState<MovementType>('expense');
    const [categoryId, setCategoryId] = useState(initialCategory);
    const [originalCategory, setOriginalCategory] = useState('');
    const [subcategoryId, setSubcategoryId] = useState('');
    const [unitId, setUnitId] = useState(personal ? '' : 'construction');
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | ''>('');
    const [purchase, setPurchase] = useState(false);
    const [creditor, setCreditor] = useState('');
    const [period, setPeriod] = useState<'all' | 'month' | 'year'>('all');
    const [month, setMonth] = useState(() => todayInArgentina().slice(0, 7));
    const [year, setYear] = useState(() => todayInArgentina().slice(0, 4));
    const [categoryFilter, setCategoryFilter] = useState('');
    const [showTools, setShowTools] = useState(false);
    const [paymentId, setPaymentId] = useState('');
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [date, setDate] = useState(todayInArgentina);
    const [workId, setWorkId] = useState('');

    useEffect(() => {
        if (!user) return;
        const unsubMov = subscribeToMovements(
            user.uid,
            (data) => { setMovements(data); setLoading(false); },
            (err) => {
                setLedgerError('No se pudo cargar el libro diario. ' + err.message);
                setLoading(false);
            },
            { account }
        );
        const unsubWorks = subscribeToWorks(
            user.uid,
            (data) => setWorks(data),
            (err) => setLedgerError('No se pudo cargar el listado de obras. ' + err.message)
        );
        return () => {
            unsubMov();
            unsubWorks();
        };
    }, [user, account]);

    const startEditing = (movement: Movement) => {
        if (activeOperation.current) return;
        setEditing(movement.id);
        setEditingAccount(account);
        setType(movement.type);
        setCategoryId(movement.categoryId ?? '');
        setOriginalCategory(movement.category);
        setSubcategoryId(movement.subcategoryId ?? '');
        setUnitId(movement.unitId ?? '');
        setPaymentMethod(movement.paymentMethod ?? '');
        setPurchase(movement.financeKind === 'purchase');
        setCreditor(movement.creditor ?? '');
        setDescription(movement.description);
        setAmount(String(movement.amount));
        setDate(movement.date);
        setWorkId(movement.workId ?? '');
        setFeedback(undefined);
        form.current?.scrollIntoView({ block: 'start' });
        form.current?.querySelector('select')?.focus({ preventScroll: true });
    };

    const cancelEditing = () => {
        setEditing(null);
        setDescription('');
        setAmount('');
        setType('expense');
        setCategoryId(initialCategory);
        setOriginalCategory('');
        setSubcategoryId('');
        setUnitId(personal ? '' : 'construction');
        setPaymentMethod('');
        setPurchase(false);
        setCreditor('');
        setWorkId('');
        setDate(todayInArgentina());
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!user || !description.trim() || !amount || activeOperation.current) return;
        activeOperation.current = true;
        setPending('save');
        setFeedback(undefined);
        try {
            const target = editing ? editingAccount : account;
            const input = { workId: target === 'household' ? '' : workId, type, account: target,
                category: originalCategory, categoryId, subcategoryId, unitId, description, amount: Number(amount), date,
                paymentMethod: paymentMethod || undefined, financeKind: purchase ? 'purchase' as const : undefined, creditor };
            let movementId: string;
            if (editing) {
                await updateMovement(editing, input);
                movementId = editing;
                cancelEditing();
            } else {
                movementId = await createMovement({ userId: user.uid, ...input });
                setDescription('');
                setAmount('');
            }
            if (target === account && ((period === 'month' && !date.startsWith(month)) || (period === 'year' && !date.startsWith(year)))) {
                setPeriod('month');
                setMonth(date.slice(0, 7));
            }
            setCategoryFilter('');
            setFeedback(target === account
                ? { kind: 'success', text: 'Movimiento guardado en ' + cashName(account) + '.', movementId }
                : { kind: 'success', text: 'Movimiento trasladado a ' + cashName(target) + '.' });
        } catch (err) {
            const reason = err instanceof Error ? ' ' + err.message : '';
            setFeedback({ kind: 'error', text: 'No se pudo guardar el movimiento. Los datos siguen en el formulario.' + reason });
        } finally {
            activeOperation.current = false;
            setPending(null);
        }
    };

    const removeMovement = async (movement: Movement) => {
        if (activeOperation.current || !window.confirm((movement.transferId ? '¿Eliminar la transferencia de las dos cajas?' :
            '¿Eliminar «' + (movement.description || movement.category) + '» de ' + cashName(account) + '?'))) return;
        activeOperation.current = true;
        setPending('delete');
        setLedgerError('');
        try {
            if (movement.financeKind && user) await financeAction(user, 'remove-movement', { id: movement.id });
            else await deleteMovement(movement.id);
            if (editing === movement.id) cancelEditing();
            if (feedback?.movementId === movement.id) setFeedback(undefined);
        } catch (err) {
            setLedgerError('No se pudo eliminar el movimiento.' + (err instanceof Error ? ' ' + err.message : ''));
        } finally {
            activeOperation.current = false;
            setPending(null);
        }
    };

    const targetAccount = editing ? editingAccount : account;
    const targetPersonal = targetAccount === 'household';
    const formCategories = categoriesFor(targetAccount, type);
    const subcategories = formCategories.find(({ id }) => id === categoryId)?.children ?? [];
    const changeClassification = (nextAccount: AccountType, nextType: MovementType) => {
        setCategoryId(categoriesFor(nextAccount, nextType)[0].id);
        setSubcategoryId('');
    };
    const prefix = period === 'month' ? month : period === 'year' ? year : '';
    const inPeriod = movements.filter((movement) => !prefix || movement.date.startsWith(prefix));
    const filters = [...new Set(inPeriod.map((movement) => movementCategory(movement).label))].sort((a, b) => a.localeCompare(b));
    const shown = inPeriod.filter((movement) => !categoryFilter || movementCategory(movement).label === categoryFilter);
    const { income: totalIncome, expense: totalExpense, operating, financial, general, jobs, categories: breakdown, financialCategories } = cashPeriod(shown);
    const { balance: availableBalance } = cashPeriod(prefix
        ? movements.filter((movement) => movement.date.slice(0, prefix.length) <= prefix) : movements);
    const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
    const start = period === 'month' ? month + '-01' : period === 'year' ? year + '-01-01'
        : movements.at(-1)?.date ?? todayInArgentina();
    const end = period === 'month' ? month + '-' + monthEnd : period === 'year' ? year + '-12-31'
        : movements[0]?.date ?? todayInArgentina();
    const chart = financeCharts(movements, { start, end });
    const savedRow = feedback?.movementId && shown.some((movement) => movement.id === feedback.movementId)
        ? 'movement-' + feedback.movementId : undefined;
    const payable = movements.find((movement) => movement.id === paymentId && remainingPayable(movement) > 0);

    const worksMap: Record<string, string> = {};
    works.forEach((w) => {
        worksMap[w.id] = w.name;
    });

    return (
        <div className="space-y-6">
            {/* Cabecera */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[#171717] tracking-tight">
                        {cashName(account)}
                    </h1>
                    <p className="text-xs text-[#717784] mt-0.5">
                        {personal ? 'Ingresos y gastos personales.' : 'Cobranzas de obras y gastos del negocio.'}
                    </p>
                </div>

                <Link to={personal ? '/finance' : '/finance/personal'}
                    className="inline-flex min-h-11 items-center rounded-lg border border-[#E5E7EB] px-3 text-sm font-bold">
                    {personal ? 'Ir a Caja MYD' : 'Ir a Caja Personal'}
                </Link>
            </div>

            <section aria-label="Filtros de caja" className="grid gap-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:grid-cols-3">
                <label className={filterLabel}>Período
                    <select className={filterControl} value={period} onChange={(e) => {
                        setPeriod(e.target.value as typeof period); setCategoryFilter('');
                    }}><option value="all">Todos los movimientos</option><option value="month">Por mes</option><option value="year">Por año</option></select>
                </label>
                {(period === 'month' || showTools) && <label className={filterLabel}>Mes
                    <input type="month" className={filterControl} value={month} onChange={(e) => {
                        if (e.target.value) { setMonth(e.target.value); setCategoryFilter(''); }
                    }} /></label>}
                {period === 'year' && <label className={filterLabel}>Año
                    <select className={filterControl} value={year} onChange={(e) => { setYear(e.target.value); setCategoryFilter(''); }}>
                        {[...new Set([year, todayInArgentina().slice(0, 4), ...movements.map((x) => x.date.slice(0, 4))])]
                            .sort().reverse().map((value) => <option key={value}>{value}</option>)}
                    </select>
                </label>}
                <label className={filterLabel}>Filtrar por categoría
                    <select className={filterControl} value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                        <option value="">Todas las categorías</option>
                        {filters.map((label) => <option key={label}>{label}</option>)}
                    </select>
                </label>
            </section>
            {/* Tarjetas de Resumen Financiero */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 shadow-2xs">
                    <p className="text-xs font-semibold text-[#717784]">Ingresos / Cobranzas</p>
                    <p className="text-2xl font-extrabold font-mono-num text-emerald-700 mt-2">
                        +${totalIncome.toLocaleString('es-AR')}
                    </p>
                </div>
                <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 shadow-2xs">
                    <p className="text-xs font-semibold text-[#717784]">{personal ? 'Egresos de Caja Personal' : 'Egresos de Caja MYD'}</p>
                    <p className="text-2xl font-extrabold font-mono-num text-red-600 mt-2">
                        -${totalExpense.toLocaleString('es-AR')}
                    </p>
                </div>
                <div className="bg-[#171717] text-white rounded-xl p-5 shadow-2xs">
                    <p className="text-xs font-medium text-neutral-400">{prefix ? 'Saldo acumulado al cierre' : 'Saldo neto de caja'}</p>
                    <p
                        className={`text-2xl font-extrabold font-mono-num mt-2 ${availableBalance >= 0 ? 'text-[#F5C518]' : 'text-red-400'
                            }`}
                    >
                        ${availableBalance.toLocaleString('es-AR')}
                    </p>
                </div>
            </div>

            <FinancialCharts data={chart} />

            <details className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                <summary className="cursor-pointer font-semibold">{personal ? 'Consumo del período' : 'Costos del período'} · {money(operating)}</summary>
                <p className="mt-2 text-sm text-[#525866]">{!personal && <>Gastos generales {money(general)} · Imputados a obras {money(jobs)} · </>}
                    Otros egresos de caja {money(financial)}</p>
                <CostBreakdown label={personal ? 'Consumo' : 'Costos operativos'} items={breakdown} />
                {financialCategories.length > 0 && <CostBreakdown label="Otros egresos de caja" items={financialCategories} />}
            </details>

            {/* Formulario de Registro de Movimiento */}
            <form
                ref={form}
                onSubmit={handleSubmit}
                className="scroll-mt-20 bg-white border border-[#E5E7EB] rounded-xl p-6 shadow-2xs space-y-4"
            >
                <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
                    <span className="w-2 h-4 rounded-xs bg-[#F5C518]" />
                    <h2 className="text-base font-bold text-[#171717]">{editing ? 'Editar movimiento de caja' : 'Registrar Movimiento de Caja'}</h2>
                    {editing && <button type="button" disabled={pending !== null} onClick={cancelEditing} className="ml-auto text-sm font-semibold hover:underline">Cancelar edición</button>}
                </div>

                <fieldset disabled={pending !== null} className="grid min-w-0 grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div>
                        <label htmlFor="finance-type" className="block text-xs font-semibold text-[#171717] mb-1">Tipo</label>
                        <select
                            id="finance-type"
                            value={type}
                            onChange={(e) => {
                                const choice = e.target.value as MovementType;
                                setType(choice); setPurchase(false); changeClassification(targetAccount, choice);
                            }}
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs font-semibold text-[#171717]"
                        >
                            <option value="income">Ingreso (+)</option>
                            <option value="expense">Egreso (-)</option>
                        </select>
                    </div>
                    <div>
                        <label htmlFor="finance-category" className="block text-xs font-semibold mb-1">Categoría</label>
                        <select id="finance-category" value={categoryId} className={filterControl}
                            onChange={(event) => { setCategoryId(event.target.value); setSubcategoryId(''); }}>
                            {!categoryId && originalCategory && <option value="">{originalCategory} (histórica)</option>}
                            {formCategories.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                        </select>
                    </div>
                    {subcategories.length > 0 && <label className={filterLabel}>Subcategoría
                        <select id="finance-subcategory" className={filterControl} required value={subcategoryId} onChange={(event) => setSubcategoryId(event.target.value)}>
                            <option value="" disabled>Elegir subcategoría</option>
                            {subcategories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                        </select>
                    </label>}
                    {!targetPersonal && type === 'expense' && <label className={filterLabel}>Unidad de negocio
                        <select className={filterControl} value={unitId} onChange={(event) => setUnitId(event.target.value)}>
                            <option value="">Sin asignar</option>
                            {Object.entries(businessUnits).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                        </select>
                    </label>}
                    <label className={filterLabel}>Medio de pago
                        <select className={filterControl} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value as PaymentMethod | '')}>
                            <option value="">Sin especificar</option>
                            {Object.entries(paymentLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                        </select>
                    </label>
                    {type === 'expense' && <label className="flex min-h-10 items-end gap-2 text-sm">
                        <input type="checkbox" checked={purchase} onChange={(event) => setPurchase(event.target.checked)} />
                        Registrar como compra pendiente de pago
                    </label>}
                    {purchase && <label className={filterLabel}>Tarjeta o proveedor
                        <input className={filterControl} value={creditor} required maxLength={100} onChange={(event) => setCreditor(event.target.value)} />
                    </label>}

                    <div>
                        <label htmlFor="finance-amount" className="block text-xs font-semibold text-[#171717] mb-1">Importe ($) *</label>
                        <input
                            id="finance-amount"
                            type="number"
                            min="0"
                            step="any"
                            required
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                            placeholder="Ej. 45000"
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs font-mono-num text-[#171717]"
                        />
                    </div>
                    <div>
                        <label htmlFor="finance-date" className="block text-xs font-semibold text-[#171717] mb-1">Fecha</label>
                        <input
                            id="finance-date"
                            required
                            type="date"
                            value={date}
                            onChange={(e) => setDate(e.target.value)}
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs text-[#171717]"
                        />
                    </div>
                    {editing && <label className="grid gap-1 text-xs font-semibold" htmlFor="finance-edit-account">Caja del movimiento
                        <select id="finance-edit-account" className="w-full rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] px-3 py-2"
                            value={editingAccount} onChange={(event) => {
                                const next = event.target.value as AccountType;
                                setEditingAccount(next); setUnitId(''); changeClassification(next, type);
                            }}>
                            <option value="myd">Caja MYD</option>
                            <option value="household">Caja Personal</option>
                        </select>
                    </label>}
                    {!targetPersonal && <div>
                        <label htmlFor="finance-workId" className="block text-xs font-semibold text-[#171717] mb-1">
                            Imputación a obra o trabajo
                        </label>
                        <select
                            id="finance-workId"
                            value={workId}
                            onChange={(e) => setWorkId(e.target.value)}
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs text-[#171717]"
                        >
                            <option value="">Gasto general / sin obra</option>
                            {workId && !works.some((work) => work.id === workId) && <option value={workId}>Obra archivada</option>}
                            {works.map((w) => (
                                <option key={w.id} value={w.id}>
                                    {w.name}
                                </option>
                            ))}
                        </select>
                    </div>}
                    <div className="sm:col-span-3 lg:col-span-5">
                        <label htmlFor="finance-description" className="block text-xs font-semibold text-[#171717] mb-1">
                            Concepto / Descripción detallada *
                        </label>
                        <input
                            id="finance-description"
                            type="text"
                            required
                            value={description}
                            onChange={(e) => setDescription(e.target.value)}
                            placeholder="Ej. Compra de bolsas de cemento y cables en corralón"
                            className="w-full px-3 py-2 bg-[#F5F6F8] focus:bg-white border border-[#E5E7EB] rounded-lg text-xs text-[#171717]"
                        />
                    </div>
                    <div className="flex items-end">
                        <button
                            type="submit"
                            className="w-full py-2 bg-[#F5C518] hover:bg-[#E0AD00] text-[#171717] font-bold rounded-lg text-xs transition cursor-pointer disabled:cursor-wait disabled:opacity-60"
                        >
                            {pending === 'save' ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar'}
                        </button>
                    </div>
                </fieldset>
                {feedback && <p role={feedback.kind === 'error' ? 'alert' : 'status'}
                    className={'rounded-lg p-3 text-sm ' + (feedback.kind === 'error' ? 'bg-red-50 text-red-800' : 'bg-green-50 text-green-800')}>
                    {feedback.text}{savedRow && <> <a href={'#' + savedRow} className="font-semibold underline">Ver movimiento</a></>}
                </p>}
                {!personal && <p className="text-xs text-[#525866]">Para acreditar un cobro al saldo de una obra, registralo desde su ficha.</p>}
            </form>

            <details open={showTools} onToggle={(event) => setShowTools(event.currentTarget.open)}
                className="rounded-xl border border-[#E5E7EB] bg-white p-4">
                <summary className="cursor-pointer font-semibold">Herramientas de caja y conciliación</summary>
                {showTools && user && <div className="mt-4"><FinanceTools user={user} account={account} movements={movements}
                    month={month} payable={payable} closePayment={() => setPaymentId('')} /></div>}
            </details>

            {/* Tabla del Libro Diario */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 shadow-2xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-bold text-[#171717]">Libro Diario de Movimientos</h2>
                    <button className={secondary} type="button" disabled={shown.length === 0} onClick={() => exportLedger(shown)}>Exportar a Excel (CSV)</button>
                </div>
                {ledgerError && <p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{ledgerError}</p>}
                {shown.length === 0 ? (
                    !ledgerError && <p className="text-xs text-[#717784] py-6 text-center">
                        {loading ? 'Cargando movimientos…' : 'Todavía no hay movimientos para este filtro.'}
                    </p>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead>
                                <tr className="border-b border-[#E5E7EB] text-[#717784] bg-[#F5F6F8]">
                                    <th className="py-3 px-3 font-semibold">Fecha</th>
                                    <th className="py-3 px-3 font-semibold">Categoría</th>
                                    <th className="py-3 px-3 font-semibold">Detalle</th>
                                    <th className="py-3 px-3 font-semibold">Importe</th>
                                    <th className="py-3 px-3 font-semibold text-right">Acción</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E5E7EB]">
                                {shown.map((mov) => (
                                    <tr key={mov.id} id={'movement-' + mov.id}
                                        className={'scroll-mt-24 hover:bg-[#F5F6F8]/60 transition ' + (mov.id === feedback?.movementId ? 'bg-[#FFF8DE]' : '')}>
                                        <td className="py-3 px-3 font-mono-num text-[#717784]">{mov.date}</td>
                                        <td className="py-3 px-3 font-medium text-[#171717]">
                                            {movementCategory(mov).label}
                                            {movementCategory(mov).subcategory && <small className="block">{movementCategory(mov).subcategory}</small>}
                                        </td>
                                        <td className="py-3 px-3 text-[#171717]">
                                            {mov.description || mov.category}
                                            {mov.routeId && <Link className="block font-semibold underline" to={'/works/routes?route=' + encodeURIComponent(mov.routeId)}>Ver recorrido</Link>}
                                            {mov.unitId && Object.hasOwn(businessUnits, mov.unitId) &&
                                                <span className="block text-[#525866]">{businessUnits[mov.unitId as keyof typeof businessUnits]}</span>}
                                            {mov.paymentMethod && <span className="block text-[#525866]">{paymentLabels[mov.paymentMethod]}</span>}
                                            {mov.financeKind === 'purchase' && <span className="block text-[#525866]">
                                                {mov.creditor} · {remainingPayable(mov) > 0 ? 'Pendiente ' + money(remainingPayable(mov)) : 'Conciliada'}</span>}
                                            {!personal && mov.workId && worksMap[mov.workId] && (
                                                <span className="ml-2 text-[11px] text-[#717784]">
                                                    · {mov.paymentScope === 'job' ? 'Trabajo' : 'Obra'}: {worksMap[mov.workId]}
                                                </span>
                                            )}
                                        </td>
                                        <td
                                            className={`py-3 px-3 font-mono-num font-bold ${mov.financeKind === 'purchase'
                                                ? 'text-[#171717]' : mov.type === 'income' ? 'text-emerald-700' : 'text-red-600'
                                                }`}
                                        >
                                            {mov.financeKind === 'purchase' ? money(mov.amount) : (mov.type === 'income' ? '+' : '-') + money(mov.amount)}
                                            {mov.financeKind === 'purchase' && <span className="block text-xs font-normal text-[#525866]">Importe de compra</span>}
                                        </td>
                                        <td className="py-3 px-3 text-right">
                                            {mov.source === 'payroll' ? <Link to={'/employees?movement=' + encodeURIComponent(mov.id)} className="font-semibold hover:underline">Editar en Liquidación</Link>
                                            : mov.source === 'work-payment' ? <Link to={'/works/' + encodeURIComponent(mov.workId ?? '') + '#cobros'}
                                                className="font-semibold hover:underline">Ver cobro en obra</Link> : <>
                                            {mov.financeKind === 'purchase' && remainingPayable(mov) > 0 &&
                                                <button type="button" className="mr-3 font-semibold underline" onClick={() => {
                                                    setPaymentId(mov.id); setShowTools(true);
                                                    requestAnimationFrame(() => document.getElementById('finance-tools')?.scrollIntoView());
                                                }}>Conciliar pago</button>}
                                            {(!mov.financeKind || mov.financeKind === 'purchase') &&
                                                <button type="button" disabled={pending !== null} onClick={() => startEditing(mov)}
                                                    className="mr-3 font-semibold hover:underline">Editar</button>}
                                            <button
                                                type="button"
                                                disabled={pending !== null}
                                                onClick={() => void removeMovement(mov)}
                                                className="text-red-600 hover:text-red-800 font-semibold hover:underline cursor-pointer"
                                            >
                                                Eliminar
                                            </button></>}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

function CostBreakdown({ label, items }: { label: string; items: ReturnType<typeof cashPeriod>['categories'] }) {
    return <div className="mt-3">
        <h3 className="text-sm font-bold">{label}</h3>
        {items.length === 0 ? <p className="text-sm text-[#525866]">Sin gastos para el período.</p> :
            <ul className="mt-1 divide-y divide-[#E5E7EB]">
                {items.map(({ label: item, subcategory, amount }) => <li key={item + '/' + (subcategory ?? '')}
                    className="flex justify-between gap-3 py-2 text-sm">
                    <span>{item}{subcategory && ' · ' + subcategory}</span><strong>{money(amount)}</strong>
                </li>)}
            </ul>}
    </div>;
}

export default FinancePage;
