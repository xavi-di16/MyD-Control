import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useMatch, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import type { Employee, PayrollRecord, WeeklyClosure, WeeklyJournal, Work } from '../../types';
import { subscribeToClosures, subscribeToJournals } from '../../services/firestore/attendanceService';
import { subscribeToEmployees, subscribeToLegacyPayrolls, updateEmployee } from '../../services/firestore/employeesService';
import { subscribeToWorks } from '../../services/firestore/worksService';
import { createEmployeeInvitation, watchLinkedEmployees } from '../../services/firestore/employeeProfilesService';
import { isCalendarDate, mondayOf, money } from '../../utils/attendance';
import { AttendanceWeek } from './AttendanceWeek';
import { EmployeeForm } from './EmployeeForm';
import { EmployeeHistory } from './EmployeeHistory';

const panel = 'rounded-xl border border-[#E5E7EB] bg-white p-4 sm:p-6';
const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#E5E7EB] px-3 text-sm font-bold disabled:opacity-50';
const employeesPath = '/employees';
const rosterPath = employeesPath + '/roster';
const newEmployeePath = employeesPath + '/new';
const personPath = (id: string) => rosterPath + '/' + encodeURIComponent(id);

interface RosterEntry { id: string; name: string; person?: Employee }

const AddEmployeeIcon = () => (
    <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="9" cy="7" r="3" />
        <path d="M3 20v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M19 8v6m-3-3h6" />
    </svg>
);

const RosterIcon = () => (
    <svg aria-hidden="true" className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 3h8l4 4v14H6zM14 3v5h4M9 12h6m-6 4h6" />
    </svg>
);

const BackLink = ({ to, text }: { to: string; text: string }) =>
    <Link to={to} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:underline">← {text}</Link>;

export const EmployeesPage = () => {
    const { user } = useAuth();
    return user && <EmployeesWorkspace key={user.uid} userId={user.uid} />;
};

const EmployeesWorkspace = ({ userId }: { userId: string }) => {
    const [params] = useSearchParams();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const creating = !!useMatch(newEmployeePath);
    const showingRoster = !!useMatch(rosterPath);
    const selectedId = useMatch(rosterPath + '/:employeeId')?.params.employeeId;
    const showingAttendance = !!useMatch(employeesPath);
    const [employees, setEmployees] = useState<Employee[]>();
    const [journals, setJournals] = useState<WeeklyJournal[]>();
    const [closures, setClosures] = useState<WeeklyClosure[]>();
    const [legacy, setLegacy] = useState<PayrollRecord[]>();
    const [works, setWorks] = useState<Work[]>();
    const [error, setError] = useState('');

    useEffect(() => {
        const onError = (err: Error) => setError(err.message);
        const subscriptions = [
            subscribeToEmployees(userId, setEmployees, onError),
            subscribeToJournals(userId, setJournals, onError),
            subscribeToClosures(userId, setClosures, onError),
            subscribeToLegacyPayrolls(userId, setLegacy, onError),
            subscribeToWorks(userId, setWorks, onError),
        ];
        return () => subscriptions.forEach((unsubscribe) => unsubscribe());
    }, [userId]);

    useEffect(() => {
        window.scrollTo(0, 0);
    }, [pathname]);

    const entries = new Map<string, RosterEntry>();
    for (const person of employees ?? []) entries.set(person.id, { id: person.id, name: person.name, person });
    for (const record of [...(legacy ?? []), ...(journals ?? [])]) {
        if (!record.employeeId || entries.has(record.employeeId)) continue;
        entries.set(record.employeeId, { id: record.employeeId, name: record.employeeName });
    }

    const selected = selectedId ? entries.get(selectedId) : undefined;
    const dataReady = employees && closures && legacy && journals && works;
    const attendancePerson = showingAttendance && params.get('person')
        ? employees?.find((employee) => employee.id === params.get('person') && employee.active) : undefined;
    const movement = params.get('movement');
    const target = movement ? journals?.find((journal) => journal.entries.some((entry) => 'payroll_' + entry.id === movement)) : undefined;
    const period = params.get('week');
    const week = period && isCalendarDate(period) && mondayOf(period) === period ? period : null;
    const focusedJournal = journals?.find((journal) => journal.employeeId === selected?.id && journal.weekStart === week);

    if (showingAttendance && movement && target) {
        return <Navigate replace to={personPath(target.employeeId) + '?' + new URLSearchParams({
            week: target.weekStart, movement,
        })} />;
    }

    if (!showingAttendance && !creating && !showingRoster && !selectedId) return <Navigate replace to={employeesPath} />;

    return (
        <div className="space-y-4 text-[#171717]">
            {showingAttendance && <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-2xl font-bold tracking-tight">Asistencia y jornales</h1>
                <div className="flex flex-wrap gap-2">
                        <Link to={newEmployeePath} className={button + ' bg-[#F5C518]'}><AddEmployeeIcon /> Agregar empleado</Link>
                        <Link to={rosterPath} className={button + ' bg-white'}><RosterIcon /> Nómina</Link>
                </div>
            </header>}

            {creating && <>
                <BackLink to={employeesPath} text="Volver a asistencia" />
                <h1 className="text-2xl font-bold tracking-tight">Agregar empleado</h1>
                <EmployeeForm userId={userId} onDone={() => navigate(employeesPath, { replace: true })} onCancel={() => navigate(employeesPath)} />
            </>}

            {showingRoster && <>
                <BackLink to={employeesPath} text="Volver a asistencia" />
                <h1 className="text-2xl font-bold tracking-tight">Nómina</h1>
                {employees && legacy && journals && <Roster entries={[...entries.values()]} />}
            </>}

            {selectedId && <>
                <BackLink to={week && selected ? personPath(selected.id) : rosterPath}
                    text={week && selected ? 'Volver al historial' : 'Volver a nómina'} />
                {dataReady && selected && (!week || !focusedJournal) && (
                    <EmployeeDetail key={selected.id} entry={selected} userId={userId} employees={employees}
                        legacy={legacy} journals={journals} closures={closures} works={works} />
                )}
                {dataReady && !selected && <p className={panel}>No encontramos a esa persona en la nómina ni en el historial.</p>}
                {dataReady && selected && week && focusedJournal && (
                    <>
                        <h1 className="text-2xl font-bold tracking-tight">{selected.name}</h1>
                        <AttendanceWeek key={selected.id + ':' + week} userId={userId}
                            employees={selected.person ? [selected.person] : []} journals={[focusedJournal]}
                            closures={closures} legacy={legacy} works={works} focused
                            target={{
                                weekStart: week, employeeId: selected.id,
                                entryId: target?.employeeId === selected.id && movement ? movement.slice('payroll_'.length) : undefined,
                            }} />
                    </>
                )}
            </>}

            {!creating && error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {!creating && !dataReady && !error && <p role="status" className="text-sm text-[#525866]">Cargando datos…</p>}
            {showingAttendance && dataReady && <>
                {attendancePerson && <BackLink to={personPath(attendancePerson.id)} text={'Volver a la ficha de ' + attendancePerson.name} />}
                <AttendanceWeek key={attendancePerson?.id ?? 'all'} userId={userId}
                    employees={attendancePerson ? [attendancePerson] : employees}
                    journals={attendancePerson ? journals.filter((journal) => journal.employeeId === attendancePerson.id) : journals}
                    closures={closures} legacy={legacy} works={works} canCloseWeek={!attendancePerson} />
            </>}
        </div>
    );
};

const Roster = ({ entries }: { entries: RosterEntry[] }) => {
    const ordered = [...entries].sort((a, b) => Number(b.person?.active ?? false) - Number(a.person?.active ?? false) || a.name.localeCompare(b.name, 'es'));
    return (
        <section className={panel} aria-label="Personas de la nómina">
            {ordered.length === 0 && <p className="text-sm text-[#525866]">Todavía no hay empleados registrados.</p>}
            <ul className="divide-y divide-[#E5E7EB]">
                {ordered.map(({ id, name, person }) => (
                    <li key={id}>
                        <Link to={personPath(id)} className="flex min-h-14 items-center justify-between gap-3 rounded-md px-2 py-2 hover:bg-[#F5F6F8]">
                            <div>
                                <p className="font-bold">{name}{person?.isOwner && ' · Propietario'}</p>
                                <p className="text-xs text-[#525866]">{person ? person.role + (person.active ? '' : ' · Inactivo') : 'Ficha archivada'}</p>
                            </div>
                            <span aria-hidden="true">›</span>
                        </Link>
                    </li>
                ))}
            </ul>
        </section>
    );
};

const EmployeeDetail = ({ entry, userId, employees, legacy, journals, closures, works }: {
    entry: RosterEntry; userId: string; employees: Employee[]; legacy: PayrollRecord[];
    journals: WeeklyJournal[]; closures: WeeklyClosure[]; works: Work[];
}) => {
    const { person, id, name } = entry;
    const hasPerson = !!person;
    const [editing, setEditing] = useState(false);
    const [linked, setLinked] = useState<Set<string>>();
    const [invite, setInvite] = useState('');
    const [copied, setCopied] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const busy = useRef(false);

    useEffect(() => {
        if (!hasPerson) return;
        return watchLinkedEmployees(userId, setLinked, (err) => setError(err.message));
    }, [userId, hasPerson]);

    const save = async (action: () => Promise<void>) => {
        if (busy.current) return;
        busy.current = true;
        setSaving(true);
        setError('');
        try {
            await action();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'No se pudo guardar el cambio.');
        } finally {
            busy.current = false;
            setSaving(false);
        }
    };

    return (
        <>
            <header className={panel + ' flex flex-wrap items-center justify-between gap-3'}>
                <div>
                    <h1 className="text-2xl font-bold tracking-tight">{name}</h1>
                    <p className="mt-1 text-sm text-[#525866]">{person
                        ? [person.role, money(person.dailyRate) + ' / día', person.isOwner && 'Propietario', !person.active && 'Inactivo'].filter(Boolean).join(' · ')
                        : 'Ficha archivada'}</p>
                    {linked?.has(id) && <p className="mt-1 text-xs text-[#525866]">Cuenta vinculada</p>}
                </div>
                {person && !editing && <div className="flex flex-wrap gap-2">
                    {person.active && <Link className={button + ' bg-[#F5C518]'}
                        to={employeesPath + '?person=' + encodeURIComponent(id)}>Marcar presentismo</Link>}
                    <button type="button" className={button} disabled={saving} onClick={() => setEditing(true)}>Editar ficha</button>
                    {linked && !linked.has(id) && person.active && !person.isOwner && <button type="button" className={button}
                        disabled={saving} onClick={() => void save(async () => {
                            setCopied(false);
                            setInvite(await createEmployeeInvitation(person));
                        })}>Invitar</button>}
                    <button type="button" className={button} disabled={saving}
                        onClick={() => void save(() => updateEmployee(id, { active: !person.active }))}>
                        {person.active ? 'Dar de baja' : 'Reactivar'}
                    </button>
                </div>}
            </header>
            {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {editing && person && <EmployeeForm userId={userId} person={person} onDone={() => setEditing(false)} onCancel={() => setEditing(false)} />}
            {invite && <div className="space-y-2 rounded-lg bg-[#FEF3C7] p-3">
                <label className="grid gap-1 text-sm font-bold">Invitación para {name}
                    <input className="min-h-11 w-full min-w-0 rounded-lg border border-[#E5E7EB] bg-white px-3 text-sm"
                        readOnly value={invite} onFocus={(event) => event.currentTarget.select()} />
                </label>
                <p className="text-xs">Compartí este enlace en privado. Se usa una sola vez y vence en 7 días.</p>
                <button type="button" className={button} onClick={() => {
                    void navigator.clipboard?.writeText(invite).then(() => setCopied(true)).catch(() => setCopied(false));
                }}>{copied ? 'Enlace copiado' : 'Copiar enlace'}</button>
            </div>}
            {!editing && <EmployeeHistory employeeId={id} name={name} detailPath={personPath(id)} employees={employees}
                legacy={legacy} journals={journals} closures={closures} works={works} />}
        </>
    );
};

export default EmployeesPage;
