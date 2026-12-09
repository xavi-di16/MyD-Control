import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type { AccountType, Movement, PaymentMethod } from '../../types';
import { categoriesFor, movementCategory, paymentLabels } from '../../utils/financeCatalog';
import { displayDate, money, todayInArgentina } from '../../utils/attendance';
import { cashCents, cents, remainingPayable } from '../../utils/financeLedger';
import { financeAction, type FinanceSetting } from '../../services/finance/financeActions';
import { downloadFinance } from './financeDownloads';

const field = 'grid min-w-0 gap-1 text-sm font-semibold';
const control = 'min-h-10 w-full rounded-lg border border-[#E5E7EB] bg-[#F5F6F8] px-2 text-sm';
const button = 'min-h-10 rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-sm font-semibold disabled:opacity-50';
const submit = button + ' bg-[#F5C518] text-[#171717]';
const grid = 'grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4';

type Props = { user: User; account: AccountType; movements: Movement[]; month: string;
    payable?: Movement; closePayment: () => void };
type FinanceAction = 'transfer' | 'opening' | 'limit' | 'fixed';

export function FinanceTools({ user, account, movements, month, payable, closePayment }: Props) {
    const [settings, setSettings] = useState<FinanceSetting[]>();
    const [section, setSection] = useState<FinanceAction>('transfer');
    const [editingFixed, setEditingFixed] = useState<Extract<FinanceSetting, { kind: 'fixed' }>>();
    const [settingsError, setSettingsError] = useState('');
    const [feedback, setFeedback] = useState<{ text: string; error?: boolean }>();
    const [saving, setSaving] = useState(false);
    const busy = useRef(false);
    const pending = useRef<{ key: string; id: string } | undefined>(undefined);
    const catalog = categoriesFor(account);
    const balance = movements.find((movement) => movement.financeKind === 'opening');

    useEffect(() => {
        const controller = new AbortController();
        void financeAction(user, 'settings', { account }, controller.signal).then((data) => {
            if (!controller.signal.aborted) setSettings(data.settings ?? []);
        }).catch((error: Error) => {
            if (!controller.signal.aborted) setSettingsError(error.message);
        });
        return () => controller.abort();
    }, [user, account]);

    const refresh = async () => {
        const data = await financeAction(user, 'settings', { account });
        setSettings(data.settings ?? []);
    };

    const run = async (action: () => Promise<void>, success: string) => {
        if (busy.current) return;
        busy.current = true;
        setSaving(true);
        setFeedback(undefined);
        try {
            await action();
            pending.current = undefined;
            setFeedback({ text: success });
        } catch (error) {
            setFeedback({ error: true, text: error instanceof Error ? error.message : 'No se pudo guardar la operación.' });
        } finally {
            setSaving(false);
            busy.current = false;
        }
    };

    const submitOperation = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const { amount, date, method, description, draw } = Object.fromEntries(new FormData(form)) as Record<string, string>;
        const input = { amount: Number(amount), date };
        const key = JSON.stringify([section, payable?.id, amount, date, method, description, draw]);
        if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
        const { id } = pending.current;
        void run(async () => {
            if (payable) {
                await financeAction(user, 'settlement', { ...input, id, purchaseId: payable.id, paymentMethod: method as PaymentMethod, reference: description });
                closePayment();
            } else if (section === 'opening') {
                await financeAction(user, 'opening', { ...input, account });
            } else {
                await financeAction(user, 'transfer', { ...input, id, from: account, ownerDraw: draw === 'on', description });
                form.reset();
            }
        }, payable ? 'Pago conciliado.' : section === 'opening' ? 'Saldo inicial guardado.' : 'Transferencia registrada en las dos cajas.');
    };

    const saveSetting = (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        const form = event.currentTarget;
        const values = Object.fromEntries(new FormData(form)) as Record<string, string>;
        const amount = Number(values.amount);
        const { categoryId, subcategoryId, description, day } = values;
        const key = JSON.stringify([section, values]);
        if (pending.current?.key !== key) pending.current = { key, id: crypto.randomUUID() };
        const setting: FinanceSetting = section === 'limit'
            ? { id: 'limit_' + month + '_' + categoryId, kind: 'limit', month, categoryId, amount }
            : { id: editingFixed?.id ?? pending.current.id, kind: 'fixed', amount, description, day: Number(day), categoryId, subcategoryId };
        void run(async () => { await financeAction(user, 'save-setting', { ...setting, account }); await refresh(); setEditingFixed(undefined); form.reset(); }, 'Guardado.');
    };

    const applyFixed = (expense: Extract<FinanceSetting, { kind: 'fixed' }>) => {
        void run(async () => {
            await financeAction(user, 'record-fixed', { id: expense.id, month });
        }, 'Gasto fijo registrado en el libro diario.');
    };

    const opening = section === 'opening' && !payable;
    const items = (settings ?? []).filter((item) => section === 'fixed' ? item.kind === 'fixed'
        : item.kind === 'limit' && item.month === month);
    const currentMonth = movements.filter((row) => row.date.startsWith(month) && row.type === 'expense' && (!row.financeKind || row.financeKind === 'purchase'));
    return <div id="finance-tools" className="space-y-4">
        {!payable && <div className="flex flex-wrap gap-2">
            {([['transfer', 'Transferencias'], ['opening', 'Saldo inicial'], ['limit', 'Presupuestos por categoría'],
                ['fixed', 'Gastos fijos']] as const).map(([id, label]) => <button key={id} type="button" aria-pressed={section === id}
                className={button} disabled={saving} onClick={() => { setSection(id); setEditingFixed(undefined); setFeedback(undefined); pending.current = undefined; }}>
                {label}</button>)}
            <button className={button} disabled={!settings} type="button" onClick={() => downloadFinance('respaldo-' + account + '-' + todayInArgentina() + '.json',
                JSON.stringify({ version: 1, account, exportedAt: new Date().toISOString(), movements, settings }, null, 2), 'application/json')}>Descargar respaldo de esta caja</button>
        </div>}
        {payable || section === 'transfer' || opening ? <form key={payable?.id ?? section} onSubmit={submitOperation} className="space-y-3">
            {payable && <div className="flex flex-wrap gap-2 items-center">
                <p className="font-bold">Conciliar {payable.description} · Pendiente {money(remainingPayable(payable))}</p>
                <button type="button" className={button} onClick={closePayment}>Cancelar pago</button>
            </div>}
            {!payable && section === 'transfer' && <p className="text-sm">Desde esta caja hacia {account === 'myd' ? 'Caja Personal' : 'Caja MYD'}.</p>}
            {opening && balance && <p className="text-sm">Saldo inicial actual {money(cashCents(balance) / 100)} al {displayDate(balance.date)}.</p>}
            <fieldset disabled={saving} className={grid}>
                <label className={field}>Importe de la operación
                    <input name="amount" className={control} type="number" min={opening ? undefined : '0.01'}
                        max={payable ? remainingPayable(payable) : undefined} step=".01" required
                        defaultValue={payable ? remainingPayable(payable) : opening && balance ? cashCents(balance) / 100 : ''} />
                </label>
                <label className={field}>Fecha de la operación<input name="date" className={control} type="date" min={payable?.date} required
                    defaultValue={opening && balance ? balance.date : todayInArgentina()} /></label>
                {!opening && <label className={field}>Referencia<input name="description" className={control} maxLength={160} /></label>}
                {payable && <label className={field}>Medio del pago<select name="method" className={control} defaultValue="transfer">
                    {Object.entries(paymentLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                </select></label>}
                {!opening && !payable && account === 'myd' && <label className="flex min-h-10 items-center gap-2 text-sm">
                    <input name="draw" type="checkbox" /> Retiro del titular</label>}
                <button type="submit" className={submit}>{payable ? 'Confirmar pago' : opening ? 'Guardar saldo inicial' : 'Registrar transferencia'}</button>
            </fieldset>
        </form> : <>
            <p className="text-sm text-[#525866]">Mes de trabajo {month.split('-').reverse().join('/')}. Cambialo en el filtro de Caja.</p>
            {settingsError ? <p role="alert" className="text-sm text-red-700">{settingsError}</p> : <form key={section + '/' + month + '/' + (editingFixed?.id ?? '')} onSubmit={saveSetting}>
                <SettingFields catalog={catalog} fixed={section === 'fixed'} disabled={saving || !settings} editing={editingFixed} />
                {editingFixed && <button type="button" className={button + ' mt-2'} onClick={() => setEditingFixed(undefined)}>Cancelar edición</button>}
            </form>}
            <ul className="divide-y divide-[#E5E7EB]">
                {items.map((item) => {
                    const category = catalog.find((entry) => entry.id === item.categoryId);
                    const amount = currentMonth.filter((x) => movementCategory(x).id === item.categoryId).reduce((sum, x) => sum + cents(x.amount), 0) / 100;
                    return <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                        <p>{item.kind === 'limit' ? category?.label : item.description + ' · Día ' + item.day}
                            {' · '}{money(item.amount)}{item.kind === 'limit' && ' · Ejecutado ' + money(amount)}</p>
                        <div className="flex flex-wrap gap-2">
                             {item.kind === 'fixed' && <>
                                <button type="button" className={button} disabled={saving} onClick={() => setEditingFixed(item)}>Editar gasto fijo</button>
                                <button type="button" className={button} disabled={saving} onClick={() => applyFixed(item)}>Registrar en el mes</button>
                            </>}
                            <button type="button" className={button} disabled={saving} onClick={() => {
                                if (window.confirm('¿Quitar esta configuración?')) void run(async () => { await financeAction(user, 'remove-setting', { id: item.id }); await refresh(); }, 'Configuración quitada.');
                            }}>Quitar</button>
                        </div>
                    </li>;
                })}
            </ul>
        </>}
        {feedback && <p role={feedback.error ? 'alert' : 'status'} className={'text-sm ' + (feedback.error ? 'text-red-700' : 'text-emerald-700')}>{feedback.text}</p>}
    </div>;
}

function SettingFields({ catalog, fixed, disabled, editing }: { catalog: ReturnType<typeof categoriesFor>;
    fixed: boolean; disabled: boolean; editing?: Extract<FinanceSetting, { kind: 'fixed' }>;
}) {
    const [categoryId, setCategoryId] = useState(editing?.categoryId ?? catalog[0]?.id ?? '');
    const children = catalog.find((entry) => entry.id === categoryId)?.children ?? [];
    return <fieldset disabled={disabled} className={grid}>
        <label className={field}>Categoría de la configuración
            <select className={control} name="categoryId" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                {catalog.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
        </label>
        {fixed && children.length > 0 && <label className={field}>Subcategoría del gasto fijo
            <select key={categoryId} name="subcategoryId" className={control} required defaultValue={categoryId === editing?.categoryId ? editing?.subcategoryId : ""}>
                <option value="" disabled>Elegir</option>
                {children.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
        </label>}
        <label className={field}>{fixed ? 'Importe habitual' : 'Tope mensual'}<input name="amount" className={control} type="number" min=".01" step=".01" defaultValue={editing?.amount} required /></label>
        {fixed && <>
            <label className={field}>Concepto del gasto fijo<input name="description" className={control} defaultValue={editing?.description} required maxLength={160} /></label>
            <label className={field}>Día habitual<input name="day" className={control} type="number" min="1" max="31" defaultValue={editing?.day ?? 1} required /></label>
        </>}
        <button className={submit} type="submit">{fixed ? 'Guardar gasto fijo' : 'Guardar tope mensual'}</button>
    </fieldset>;
}
