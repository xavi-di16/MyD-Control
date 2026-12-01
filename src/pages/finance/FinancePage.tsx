// src/pages/finance/FinancePage.tsx
import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { Movement, MovementType, AccountType, Work } from '../../types';
import {
    subscribeToMovements,
    createMovement,
    deleteMovement,
    updateMovement,
} from '../../services/firestore/financeService';
import { subscribeToWorks } from '../../services/firestore/worksService';
import { todayInArgentina } from '../../utils/attendance';

const businessCategories = ['Materiales', 'Jornales / Adelantos', 'Herramientas / Inversión', 'Pago de Deuda', 'General'];
const personalCategories = ['Hogar / Personal', 'Alimentos', 'Servicios', 'Transporte', 'General'];

export const FinancePage = ({ account = 'myd' }: { account?: AccountType }) => {
    const personal = account === 'household';
    const categories = personal ? personalCategories : businessCategories;
    const { user } = useAuth();
    const [movements, setMovements] = useState<Movement[]>([]);
    const [works, setWorks] = useState<Work[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState<string | null>(null);
    const [editingAccount, setEditingAccount] = useState(account);
    const [saving, setSaving] = useState(false);
    const [notice, setNotice] = useState('');
    const form = useRef<HTMLFormElement>(null);

    const [type, setType] = useState<MovementType>('expense');
    const [category, setCategory] = useState(categories[0]);
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [date, setDate] = useState(todayInArgentina);
    const [workId, setWorkId] = useState('');

    useEffect(() => {
        if (!user) return;
        const unsubMov = subscribeToMovements(
            user.uid,
            (data) => setMovements(data),
            (err) => setError(err.message),
            { account }
        );
        const unsubWorks = subscribeToWorks(
            user.uid,
            (data) => setWorks(data),
            (err) => setError(err.message)
        );
        return () => {
            unsubMov();
            unsubWorks();
        };
    }, [user, account]);

    const startEditing = (movement: Movement) => {
        setEditing(movement.id);
        setEditingAccount(account);
        setType(movement.type);
        setCategory(movement.category);
        setDescription(movement.description);
        setAmount(String(movement.amount));
        setDate(movement.date);
        setWorkId(movement.workId ?? '');
        setError(null);
        setNotice('');
        form.current?.scrollIntoView({ block: 'start' });
        form.current?.querySelector('select')?.focus({ preventScroll: true });
    };

    const cancelEditing = () => {
        setEditing(null);
        setDescription('');
        setAmount('');
        setType('expense');
        setCategory(categories[0]);
        setWorkId('');
        setDate(todayInArgentina());
    };

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!user || !description.trim() || !amount || saving) return;
        setSaving(true);
        setError(null);
        setNotice('');
        try {
            const target = editing ? editingAccount : account;
            const input = { workId: target === 'household' ? '' : workId, type, account: target, category, description, amount: Number(amount), date };
            if (editing) {
                await updateMovement(editing, input);
                if (target !== account) setNotice('Movimiento trasladado a ' + (target === 'household' ? 'Caja Personal.' : 'Caja MYD.'));
                cancelEditing();
            } else {
                await createMovement({ userId: user.uid, ...input });
                setDescription('');
                setAmount('');
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Error al guardar movimiento.');
        } finally {
            setSaving(false);
        }
    };

    const totalIncome = movements.filter((movement) => movement.type === 'income').reduce((sum, movement) => sum + movement.amount, 0);
    const totalExpense = movements.filter((movement) => movement.type === 'expense').reduce((sum, movement) => sum + movement.amount, 0);
    const availableBalance = totalIncome - totalExpense;
    const targetPersonal = editing ? editingAccount === 'household' : personal;
    const formCategories = targetPersonal ? personalCategories : businessCategories;

    const worksMap: Record<string, string> = {};
    works.forEach((w) => {
        worksMap[w.id] = w.name;
    });

    return (
        <div className="space-y-6">
            {notice && <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800">{notice}</p>}
            {/* Cabecera */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-[#171717] tracking-tight">
                        {personal ? 'Caja Personal' : 'Caja MYD'}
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

            {error && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
                    {error}
                </div>
            )}

            {/* Tarjetas de Resumen Financiero */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 shadow-2xs">
                    <p className="text-xs font-semibold text-[#717784]">Ingresos / Cobranzas</p>
                    <p className="text-2xl font-extrabold font-mono-num text-emerald-700 mt-2">
                        +${totalIncome.toLocaleString('es-AR')}
                    </p>
                </div>
                <div className="bg-white border border-[#E5E7EB] rounded-xl p-5 shadow-2xs">
                    <p className="text-xs font-semibold text-[#717784]">{personal ? 'Gastos personales' : 'Egresos MYD'}</p>
                    <p className="text-2xl font-extrabold font-mono-num text-red-600 mt-2">
                        -${totalExpense.toLocaleString('es-AR')}
                    </p>
                </div>
                <div className="bg-[#171717] text-white rounded-xl p-5 shadow-2xs">
                    <p className="text-xs font-medium text-neutral-400">Saldo Neto Disponible</p>
                    <p
                        className={`text-2xl font-extrabold font-mono-num mt-2 ${availableBalance >= 0 ? 'text-[#F5C518]' : 'text-red-400'
                            }`}
                    >
                        ${availableBalance.toLocaleString('es-AR')}
                    </p>
                </div>
            </div>

            {/* Formulario de Registro de Movimiento */}
            <form
                ref={form}
                onSubmit={handleSubmit}
                className="scroll-mt-20 bg-white border border-[#E5E7EB] rounded-xl p-6 shadow-2xs space-y-4"
            >
                <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
                    <span className="w-2 h-4 rounded-xs bg-[#F5C518]" />
                    <h2 className="text-base font-bold text-[#171717]">{editing ? 'Editar movimiento de caja' : 'Registrar Movimiento de Caja'}</h2>
                    {editing && <button type="button" disabled={saving} onClick={cancelEditing} className="ml-auto text-sm font-semibold hover:underline">Cancelar edición</button>}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div>
                        <label htmlFor="finance-type" className="block text-xs font-semibold text-[#171717] mb-1">Tipo</label>
                        <select
                            id="finance-type"
                            value={type}
                            onChange={(e) => setType(e.target.value as MovementType)}
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs font-semibold text-[#171717]"
                        >
                            <option value="income">Ingreso (+)</option>
                            <option value="expense">Egreso (-)</option>
                        </select>
                    </div>
                    <div>
                        <label htmlFor="finance-category" className="block text-xs font-semibold text-[#171717] mb-1">Categoría</label>
                        <select
                            id="finance-category"
                            value={category}
                            onChange={(e) => setCategory(e.target.value)}
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs text-[#171717]"
                        >
                            {formCategories.map((item) => <option key={item} value={item}>{item}</option>)}
                            {!formCategories.includes(category) && <option>{category}</option>}
                        </select>
                    </div>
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
                            value={editingAccount} onChange={(event) => setEditingAccount(event.target.value as AccountType)}>
                            <option value="myd">Caja MYD</option>
                            <option value="household">Caja Personal</option>
                        </select>
                    </label>}
                    {!targetPersonal && <div>
                        <label htmlFor="finance-workId" className="block text-xs font-semibold text-[#171717] mb-1">
                            Obra (Opcional)
                        </label>
                        <select
                            id="finance-workId"
                            value={workId}
                            onChange={(e) => setWorkId(e.target.value)}
                            className="w-full px-3 py-2 bg-[#F5F6F8] border border-[#E5E7EB] rounded-lg text-xs text-[#171717]"
                        >
                            <option value="">General</option>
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
                            disabled={saving}
                            className="w-full py-2 bg-[#F5C518] hover:bg-[#E0AD00] text-[#171717] font-bold rounded-lg text-xs transition cursor-pointer"
                        >
                            {saving ? 'Guardando…' : editing ? 'Guardar cambios' : 'Guardar'}
                        </button>
                    </div>
                </div>
                {!personal && <p className="text-xs text-[#525866]">Para acreditar un cobro al saldo de una obra, registralo desde su ficha.</p>}
            </form>

            {/* Tabla del Libro Diario */}
            <div className="bg-white border border-[#E5E7EB] rounded-xl p-6 shadow-2xs">
                <h2 className="text-base font-bold text-[#171717] mb-4">Libro Diario de Movimientos</h2>
                {movements.length === 0 ? (
                    <p className="text-xs text-[#717784] py-6 text-center">
                        Todavía no hay movimientos en esta caja.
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
                                {movements.map((mov) => (
                                    <tr key={mov.id} className="hover:bg-[#F5F6F8]/60 transition">
                                        <td className="py-3 px-3 font-mono-num text-[#717784]">{mov.date}</td>
                                        <td className="py-3 px-3 font-medium text-[#171717]">{mov.category}</td>
                                        <td className="py-3 px-3 text-[#171717]">
                                            {mov.description || mov.category}
                                            {!personal && mov.workId && worksMap[mov.workId] && (
                                                <span className="ml-2 text-[11px] text-[#717784]">
                                                    · {mov.paymentScope === 'job' ? 'Trabajo' : 'Obra'}: {worksMap[mov.workId]}
                                                </span>
                                            )}
                                        </td>
                                        <td
                                            className={`py-3 px-3 font-mono-num font-bold ${mov.type === 'income' ? 'text-emerald-700' : 'text-red-600'
                                                }`}
                                        >
                                            {mov.type === 'income' ? '+' : '-'}${mov.amount.toLocaleString('es-AR')}
                                        </td>
                                        <td className="py-3 px-3 text-right">
                                            {mov.source === 'payroll' ? <Link to={'/employees?movement=' + encodeURIComponent(mov.id)} className="font-semibold hover:underline">Editar en Liquidación</Link>
                                            : mov.source === 'work-payment' ? <Link to={'/works/' + encodeURIComponent(mov.workId ?? '') + '#cobros'}
                                                className="font-semibold hover:underline">Ver cobro en obra</Link> : <>
                                            <button type="button" disabled={saving} onClick={() => startEditing(mov)} className="mr-3 font-semibold hover:underline">Editar</button>
                                            <button
                                                type="button"
                                                onClick={() => deleteMovement(mov.id)}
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

export default FinancePage;
