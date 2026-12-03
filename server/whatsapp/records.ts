import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { AttendanceStatus, Employee, PayrollEntry, WeeklyJournal, Work } from '../../src/types/index.js';
import { addDays, mondayOf, roundMoney, summarizeJournal, todayInArgentina } from '../../src/utils/attendance.js';
import { mapPosition } from '../../src/utils/coordinates.js';
import { readWork } from '../../src/utils/workRecords.js';
import { groupWorkSites, normalizeLocation } from '../../src/utils/workSites.js';
import type { ChatMessage } from './meta.js';
import { amount, day, fields, pick, reject, summary, type Operation } from './menu.js';

type Values = Record<string, string | number | boolean | null>;
export type ExternalPlan = { kind: 'budget' | 'technical' | 'company' | 'upload'; body: Record<string, unknown> };
export type Plan = {
    kind: 'record' | 'attendance' | 'payroll' | 'week' | ExternalPlan['kind'];
    collection?: 'works' | 'tasks' | 'employees' | 'movements';
    body: Record<string, unknown>;
    dependencies?: { workId?: string; employeeId?: string };
};
type Prepared = { plan: Plan; preview: string };
type References = ReturnType<typeof references>;

export const references = (db: Firestore, tx: Transaction, uid: string) => {
    const owned = (name: string) => tx.get(db.collection(name).where('userId', '==', uid));
    const works = async () => (await owned('works')).docs.map((item) => readWork(item.id, item.data()));
    const employees = async () => (await owned('employees')).docs
        .map((item) => ({ ...item.data(), id: item.id } as Employee)).filter((item) => item.active !== false);
    const jobs = async () => (await works()).map((work) => ({ ...work, label: work.name + ' · ' + work.client }));
    const sites = async () => groupWorkSites(await works()).map(({ site }) => ({ ...site, label: site.name + ' · ' + site.client }));
    const find = <T extends { id: string; name: string; label?: string }>(list: T[], term: string, label: string): T => {
        const exactId = list.find(({ id }) => id === term || '#' + id === term);
        if (exactId) return exactId;
        const key = normalizeLocation(term);
        const exact = list.filter((item) => normalizeLocation(item.name) === key || normalizeLocation(item.label ?? '') === key);
        if (exact.length === 1) return exact[0];
        const options = exact.map((item) => (item.label ?? item.name) + ' · #' + item.id).slice(0, 8).join('\n');
        return reject(exact.length ? 'Hay más de un resultado. Copiá el código que empieza con #.\n' + options
            : 'No encontré ' + label + ' en tu cuenta. Escribí «obras» o «empleados» para ver los nombres.');
    };
    return {
        work: async (term: string, type: 'site' | 'job' = 'job') =>
            find(await (type === 'site' ? sites() : jobs()), term, type === 'site' ? 'la obra' : 'el trabajo'),
        employee: async (term: string) => find(await employees(), term, 'el empleado'),
        list: async (type: 'obras' | 'empleados') => {
            const data = type === 'obras' ? await jobs() : (await employees()).map((item) => ({ ...item, label: item.name }));
            const rows = data.sort((a, b) => a.label.localeCompare(b.label, 'es-AR')).slice(0, 35)
                .map(({ label, id }) => label.slice(0, 80) + ' · #' + id).join('\n');
            return rows ? (type === 'obras' ? '*Obras y trabajos*\n' : '*Empleados activos*\n') + rows
                + (data.length > 35 ? '\nHay más registros. También podés usar su nombre exacto o consultar la web.' : '')
                : 'Todavía no hay registros en esta lista.';
        },
    };
};

const statuses = { planificada: 'planned', 'en ejecucion': 'active', pausa: 'paused', 'en pausa': 'paused', terminada: 'completed', finalizada: 'completed' } as const;
const priorities = { baja: 'low', media: 'medium', alta: 'high' } as const;
const payrollTypes = { pago: 'payment', adelanto: 'advance', reintegro: 'reimbursement' } as const;
const paymentMethods = { efectivo: 'cash', transferencia: 'transfer', otro: 'other' } as const;
const attendanceStatuses = { presente: 'present', 'media jornada': 'half', ausente: 'absent' } as const;
const locationFields = (site?: Work) => ({
    address: site?.address ?? '', locality: site?.locality ?? '', latitude: site?.latitude ?? null,
    longitude: site?.longitude ?? null, locationApproximate: site?.locationApproximate ?? false,
});
const confirm = (operation: Operation, plan: Plan, details: [string, string | number | undefined][]): Prepared =>
    ({ plan, preview: summary(operation, details) });
const record = (collection: Plan['collection'], body: Values, dependencies?: Plan['dependencies']): Plan =>
    ({ kind: 'record', collection, body, ...(dependencies && { dependencies }) });
const chosen = (workId = '', employeeId = '') => ({ workId, employeeId });

export async function prepare(operation: Operation, input: string, refs: References, id: string): Promise<Prepared> {
    const values = fields(operation, input);
    const [a = '', b = '', c = '', d = '', e = '', f = '', g = '', h = '', i = '', j = ''] = values;
    const today = todayInArgentina();
    switch (operation) {
        case 'tarea': {
            const dueDate = day(b);
            const priority = pick(c || 'media', priorities, 'prioridad');
            const employee = d ? await refs.employee(d) : undefined;
            const work = e ? await refs.work(e) : undefined;
            const dependencies = chosen(work?.id, employee?.id);
            return confirm(operation, record('tasks', { title: a, dueDate, priority, ...dependencies, description: f, status: 'pending' }, dependencies),
                [['Título', a], ['Vence', dueDate], ['Prioridad', c || 'media'], ['Asignada a', employee?.name || 'Sin asignar'], ['Trabajo', work?.name], ['Detalle', f]]);
        }
        case 'movimiento': {
            const account = pick(a, { empresa: 'myd', myd: 'myd', personal: 'household', domestica: 'household' }, 'caja');
            const type = pick(b, { ingreso: 'income', egreso: 'expense' }, 'tipo de movimiento');
            const value = amount(c);
            const date = day(f, today);
            if (account === 'household' && g) reject('Los movimientos personales van en tu Caja Personal. Borrá el campo Trabajo para seguir.');
            const work = g ? await refs.work(g) : undefined;
            const category = e || (account === 'household' ? 'Hogar / Personal' : 'General');
            const dependencies = chosen(work?.id);
            return confirm(operation, record('movements', { account, type, amount: value, description: d, category, date, ...dependencies }, dependencies),
                [['Caja', account === 'myd' ? 'Empresa' : 'Personal'], ['Tipo', b], ['Importe', value], ['Concepto', d], ['Categoría', category], ['Fecha', date], ['Trabajo', work?.name]]);
        }
        case 'cobro': {
            const paymentScope = pick(f || 'trabajo', { obra: 'site', trabajo: 'job' }, 'alcance');
            const work = await refs.work(a, paymentScope);
            const value = amount(b);
            const paymentMethod = pick(c || 'otro', paymentMethods, 'medio de pago');
            const date = day(d, today);
            return confirm(operation, record('movements', { account: 'myd', type: 'income', workId: work.id,
                amount: value, description: e, category: 'Cobranza Obra', date, source: 'work-payment', paymentScope, paymentMethod }, chosen(work.id)),
            [[paymentScope === 'site' ? 'Obra' : 'Trabajo', work.name], ['Importe', value], ['Medio', c || 'otro'], ['Fecha', date], ['Referencia', e], ['Caja', 'Empresa']]);
        }
        case 'obra':
        case 'trabajo': {
            const site = operation === 'trabajo' ? await refs.work(a, 'site') : undefined;
            const [name, client, address, locality = '', state, start, end, description, budget, costs] = site
                ? [b, site.client, site.address, site.locality, d, e, f, c, g, h] : [a, b, c, d, e, f, g, h, i, j];
            const status = pick(state || 'planificada', statuses, 'estado');
            const startDate = day(start, today);
            const estimatedEndDate = day(end);
            if (estimatedEndDate && estimatedEndDate < startDate) reject('La fecha prevista debe ser igual o posterior al inicio.');
            const agreedBudget = budget ? amount(budget, true) : 0;
            const estimatedCosts = costs ? amount(costs, true) : 0;
            return confirm(operation, record('works', {
                ...locationFields(site), name, client, address, locality, status, startDate, estimatedEndDate,
                description, agreedBudget, estimatedCosts, collectedAmount: 0, ...(site && { siteId: site.id }),
            }, chosen(site?.id)), [['Nombre', name], ['Obra', site?.name], ['Cliente', client], ['Domicilio', address], ['Localidad', locality],
                ['Estado', state || 'planificada'], ['Inicio', startDate], ['Fin previsto', estimatedEndDate], ['Detalle', description],
                ['Presupuesto', budget ? agreedBudget : undefined], ['Costos estimados', costs ? estimatedCosts : undefined]]);
        }
        case 'empleado': {
            const dailyRate = amount(c, true);
            const owner = pick(d || 'no', { si: 'si', no: 'no' }, 'propietario');
            return confirm(operation, record('employees', { name: a, role: b, dailyRate, active: true, isOwner: owner === 'si' }),
                [['Nombre', a], ['Rol', b], ['Jornal', dailyRate], ['Propietario', owner]]);
        }
        case 'asistencia': {
            const employee = await refs.employee(a);
            const status = pick(b, attendanceStatuses, 'asistencia');
            const date = day(c, today);
            const work = d ? await refs.work(d) : undefined;
            if (date > today) reject('La asistencia se puede registrar hasta hoy.');
            if (e && status === 'absent') reject('El jornal corregido corresponde a un día trabajado.');
            const rate = e ? amount(e, true) : null;
            return confirm(operation, { kind: 'attendance', body: { date, status, workName: work?.name ?? '', rate }, dependencies: chosen(work?.id, employee.id) },
                [['Empleado', employee.name], ['Asistencia', b], ['Fecha', date], ['Trabajo', work?.name], ['Jornal corregido', rate ?? undefined]]);
        }
        case 'jornal': {
            const employee = await refs.employee(a);
            const kind = pick(b, payrollTypes, 'movimiento de jornal');
            const date = day(d, today);
            const weekStart = day(f, mondayOf(date));
            if (date > today || weekStart > today || mondayOf(weekStart) !== weekStart) reject('Usá una fecha hasta hoy y el lunes de la semana liquidada.');
            const value = amount(c);
            return confirm(operation, { kind: 'payroll', body: { kind, date, amount: value, reference: e, weekStart }, dependencies: chosen('', employee.id) },
                [['Empleado', employee.name], ['Movimiento', b], ['Importe', value], ['Fecha', date], ['Referencia', e], ['Semana del', weekStart]]);
        }
        case 'semana': {
            const weekStart = day(a);
            if (mondayOf(weekStart) !== weekStart || addDays(weekStart, 4) > today) reject('Ingresá el lunes de la semana. Se puede cerrar a partir del viernes.');
            return confirm(operation, { kind: 'week', body: { weekStart } }, [['Semana del', weekStart]]);
        }
        case 'presupuesto':
        case 'informe': {
            const work = normalizeLocation(a) === 'independiente' ? undefined : await refs.work(a);
            const budget = operation === 'presupuesto';
            const date = day(budget ? j : f, today);
            const client = (budget ? f : c) || work?.client || '';
            const workName = g || work?.name || '';
            if (!client || (budget && !workName)) reject('Para un documento independiente ingresá el cliente y, para el presupuesto, el nombre de la obra.');
            const number = (budget ? i : e) || date.replaceAll('-', '') + '-' + id.slice(-6).toUpperCase();
            const price = budget ? amount(b, true) : undefined;
            const description = budget ? c : b;
            const draft = { number, date, client, detail: budget ? work?.address || workName : d || work?.address || work?.name || '',
                description, sections: [], notes: budget ? h : '', price: price === undefined ? '' : String(price),
                deadline: budget ? d : '', payment: budget ? e : '' };
            return confirm(operation, { kind: budget ? 'budget' : 'technical', body: { workId: work?.id ?? '', workName, draft }, dependencies: chosen(work?.id) },
                [['Cliente', client], ['Trabajo', work?.name || workName], ['Fecha de emisión', date], ['Importe', price], ['Plazo', draft.deadline],
                    ['Forma de pago', draft.payment], ['Texto', excerpt(description)], ['Observaciones', excerpt(draft.notes)],
                    ['Guardado', budget && work ? 'Actualiza el presupuesto del trabajo en Drive y su importe en la obra.' : 'Se guarda en Google Drive y Documentos.']]);
        }
        case 'cierre': {
            const start = day(a);
            const end = day(b);
            if (start > end) reject('La fecha final debe ser igual o posterior a la inicial.');
            return confirm(operation, { kind: 'company', body: { period: { start, end }, observations: c } },
                [['Desde', start], ['Hasta', end], ['Observaciones', excerpt(c)], ['Guardado', 'Google Drive y el historial de Informes y Cierres.']]);
        }
        case 'archivo':
            return reject('Adjuntá el PDF o la foto para empezar.');
    }
}

function excerpt(text: string) {
    return text.length > 320 ? text.slice(0, 320) + '…' : text;
}

export const applyPin = (prepared: Prepared, location: ChatMessage['location']) => {
    const pin = mapPosition(location?.latitude, location?.longitude);
    if (!pin) return reject('Ubicación inválida. Enviá un pin desde el menú de adjuntos de WhatsApp.');
    prepared.plan.body.latitude = pin[0];
    prepared.plan.body.longitude = pin[1];
    prepared.preview = prepared.preview.replace('\n\nConfirmá', '\n📍 Ubicación recibida\n\nConfirmá');
    return prepared;
};

export const prepareUpload = async (media: NonNullable<ChatMessage['media']>, term: string, refs: References) => {
    const work = normalizeLocation(term) === 'general' ? undefined : await refs.work(term);
    return confirm('archivo', { kind: 'upload', body: { ...media, workName: work?.name ?? '', client: work?.client ?? '' },
        dependencies: chosen(work?.id) }, [['Archivo', media.filename || 'Foto de WhatsApp'], ['Trabajo', work?.name || 'General'], ['Destino', 'Google Drive y Documentos → Archivos']]);
};

export const saveRecord = async (db: Firestore, tx: Transaction, uid: string, id: string, plan: Plan) => {
    const workId = plan.dependencies?.workId;
    const employeeId = plan.dependencies?.employeeId;
    const [work, employeeDoc] = await Promise.all([
        workId ? tx.get(db.collection('works').doc(workId)) : undefined,
        employeeId ? tx.get(db.collection('employees').doc(employeeId)) : undefined,
    ]);
    if (workId && work?.data()?.userId !== uid) reject('El trabajo cambió. Cancelá la carga y elegilo de nuevo.');
    const employee = employeeDoc?.data() as Employee | undefined;
    if (employeeId && (employee?.userId !== uid || employee.active === false)) reject('El empleado ya no está activo en tu nómina.');

    const createdAt = new Date().toISOString();
    if (plan.kind === 'record' && plan.collection) {
        const prefix = plan.body.source === 'work-payment' ? 'work_payment_' : 'wa_';
        tx.create(db.collection(plan.collection).doc(prefix + id), { ...plan.body, userId: uid, createdAt });
        return;
    }
    if (plan.kind === 'week') {
        const weekStart = String(plan.body.weekStart);
        const ref = db.collection('staff').doc(uid).collection('weeklyClosures').doc(weekStart);
        if (!(await tx.get(ref)).exists) tx.set(ref, { weekStart, closedAt: createdAt });
        return;
    }
    if (!employee || !employeeId) return reject('No se encuentra el empleado.');
    const date = String(plan.body.date);
    const weekStart = plan.kind === 'payroll' ? String(plan.body.weekStart) : mondayOf(date);
    const ref = db.collection('staff').doc(uid).collection('weeklyJournals').doc(weekStart + '_' + employeeId);
    const journal = (await tx.get(ref)).data() as WeeklyJournal | undefined ?? {
        userId: uid, employeeId, employeeName: employee.name, isOwner: employee.isOwner ?? false, weekStart, days: {}, entries: [], createdAt,
    };

    if (plan.kind === 'attendance') {
        if (journal.days[date]?.status && journal.days[date].status !== 'pending') {
            reject('Ya hay asistencia confirmada ese día. Podés corregirla desde Jornales en la web.');
        }
        const status = plan.body.status as AttendanceStatus;
        journal.days[date] = {
            status, dailyRate: typeof plan.body.rate === 'number' ? plan.body.rate
                : status === 'absent' ? null : roundMoney(Math.max(0, Number(employee.dailyRate) || 0)),
            workId: workId ?? '', workName: work?.data()?.name ?? '',
        };
    } else {
        const entry: PayrollEntry = { id: 'wa_' + id, kind: plan.body.kind as PayrollEntry['kind'],
            amount: Number(plan.body.amount), reference: String(plan.body.reference), date };
        if (journal.entries.some((item) => item.kind === entry.kind && (entry.reference
            ? item.reference.toLowerCase() === entry.reference.toLowerCase() : item.date === date && item.amount === entry.amount))) {
            reject('Ya hay un movimiento igual. Si es otro comprobante, cargalo con su referencia.');
        }
        if (entry.kind === 'payment' && entry.amount > summarizeJournal(journal).pendingBalance) {
            reject('El pago supera el saldo pendiente. Revisá el importe o la semana liquidada.');
        }
        const cashRecorded = entry.kind !== 'reimbursement';
        if (cashRecorded) {
            tx.create(db.collection('movements').doc('payroll_' + entry.id), {
                userId: uid, employeeId, account: 'myd', type: 'expense', source: 'payroll',
                category: journal.isOwner ? 'Remuneración del propietario' : 'Jornales / Adelantos',
                description: (entry.kind === 'advance' ? 'Adelanto' : 'Pago de jornal') + ' · ' + journal.employeeName,
                amount: entry.amount, date, voided: false, payrollJournalId: ref.id, payrollEntryIndex: journal.entries.length, createdAt,
            });
        }
        journal.entries.push({ ...entry, cashRecorded });
    }
    tx.set(ref, journal);
};
