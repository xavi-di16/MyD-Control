import { useRef, useState, type FormEvent } from 'react';
import { createEmployee, updateEmployee } from '../../services/firestore/employeesService';
import type { Employee } from '../../types';

const control = 'min-h-11 min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm';

export const EmployeeForm = ({ userId, person, onDone, onCancel }: {
    userId: string;
    person?: Employee;
    onDone: () => void;
    onCancel: () => void;
}) => {
    const [form, setForm] = useState({
        name: person?.name ?? '',
        role: person?.role ?? 'Operario',
        dailyRate: person ? String(person.dailyRate) : '',
        isOwner: person?.isOwner ?? false,
    });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);

    const submit = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (busy.current) return;
        const name = form.name.trim();
        if (!name) {
            setError('Ingresá el nombre de la persona.');
            return;
        }
        busy.current = true;
        setSaving(true);
        setError('');
        const data = { name, role: form.role.trim() || 'Operario', dailyRate: Number(form.dailyRate), isOwner: form.isOwner };
        try {
            if (person) await updateEmployee(person.id, data);
            else await createEmployee({ userId, ...data });
            onDone();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el empleado.');
        } finally {
            busy.current = false;
            setSaving(false);
        }
    };

    return (
        <form className="space-y-3 rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6"
            aria-label={person ? 'Editar ficha' : 'Alta de empleado'} onSubmit={(event) => void submit(event)}>
            <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-3">
                <label className="grid gap-1 text-xs font-semibold">Nombre
                    <input required className={control} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                </label>
                <label className="grid gap-1 text-xs font-semibold">Rol
                    <input className={control} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
                </label>
                <label className="grid gap-1 text-xs font-semibold">Valor del jornal ($)
                    <input required type="number" min="0" step="0.01" className={control} value={form.dailyRate}
                        onChange={(e) => setForm({ ...form, dailyRate: e.target.value })} />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.isOwner} onChange={(e) => setForm({ ...form, isOwner: e.target.checked })} />
                    Propietario
                </label>
            </fieldset>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={saving} className="min-h-11 rounded-lg bg-[#F5C518] px-4 text-sm font-bold disabled:opacity-50">
                    {saving ? 'Guardando…' : person ? 'Guardar cambios' : 'Registrar en nómina'}
                </button>
                <button type="button" disabled={saving} onClick={onCancel} className={control}>Cancelar</button>
            </div>
        </form>
    );
};
