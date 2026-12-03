import { useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import type { Task } from '../types';
import { calendarAction } from '../services/calendar/googleCalendarService';
import { subscribeToUserTasks } from '../services/firestore/tasksService';
import { subscribeToEmployees } from '../services/firestore/employeesService';

type Connection = 'checking' | 'connected' | 'disconnected' | 'unavailable';

export const useGoogleCalendar = (user: User | null) => {
    const [connection, setConnection] = useState<Connection>('checking');
    const [message, setMessage] = useState('');
    const [busy, setBusy] = useState(false);
    const [refresh, setRefresh] = useState(0);
    const [recheck, setRecheck] = useState(0);
    const [revision, setRevision] = useState<string>();

    useEffect(() => {
        if (!user) return;
        const request = new AbortController();
        void calendarAction(user, 'state', request.signal).then(({ state }) => {
            if (!request.signal.aborted) setConnection(state === 'connected' ? 'connected' : 'disconnected');
        }).catch((error: Error) => {
            if (request.signal.aborted) return;
            setConnection('unavailable');
            setMessage(error.message);
        });
        return () => request.abort();
    }, [user, recheck]);

    useEffect(() => {
        if (!user || connection !== 'connected') return;
        let tasks: Task[] | undefined;
        let ownerIds: Set<string> | undefined;
        const updateRevision = () => {
            if (!tasks || !ownerIds) return;
            const relevant = tasks.filter((task) => task.status !== 'completed' && task.dueDate
                && (!task.employeeId || ownerIds?.has(task.employeeId)));
            setRevision(JSON.stringify(relevant.map((task) => [task.id, task.dueDate, task.title, task.description])));
        };
        const onError = (error: Error) => setMessage('No se pudo preparar la sincronización de tareas. ' + error.message);
        const stopTasks = subscribeToUserTasks(user.uid, (items) => {
            tasks = items;
            updateRevision();
        }, onError);
        const stopEmployees = subscribeToEmployees(user.uid, (items) => {
            ownerIds = new Set(items.filter(({ isOwner }) => isOwner).map(({ id }) => id));
            updateRevision();
        }, onError);
        return () => { stopTasks(); stopEmployees(); };
    }, [user, connection]);

    useEffect(() => {
        if (!user || connection !== 'connected' || (revision === undefined && !refresh)) return;
        const request = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        const sync = async (retries = 0) => {
            setBusy(true);
            try {
                const { state } = await calendarAction(user, 'sync', request.signal);
                if (request.signal.aborted) return;
                if (state === 'busy' && retries < 3) {
                    timer = setTimeout(() => void sync(retries + 1), 2500);
                    return;
                }
                if (state === 'disconnected') {
                    setRevision(undefined);
                    setConnection('disconnected');
                }
                setMessage(state === 'busy' ? 'Hay otra sincronización en curso. Podés volver a intentar.'
                    : state === 'disconnected' ? 'Conectá tu cuenta para volver a sincronizar el calendario.' : 'Calendario actualizado.');
            } catch (error) {
                if (!request.signal.aborted) setMessage(error instanceof Error ? error.message : 'No se pudo sincronizar el calendario.');
            } finally {
                if (!request.signal.aborted) setBusy(false);
            }
        };
        timer = setTimeout(() => void sync(), 600);
        return () => {
            clearTimeout(timer);
            request.abort();
        };
    }, [connection, user, revision, refresh]);

    const changeConnection = async () => {
        if (!user || busy) return;
        setBusy(true);
        setMessage('');
        try {
            if (connection === 'connected') {
                await calendarAction(user, 'disconnect');
                setRevision(undefined);
                setRefresh(0);
                setConnection('disconnected');
                setMessage('Calendario desconectado. Los eventos ya creados se conservan en Google Calendar.');
            } else {
                const { url } = await calendarAction(user, 'connect');
                if (!url) throw new Error('No se pudo iniciar la autorización de Google.');
                window.location.assign(url);
            }
        } catch (error) {
            setMessage(error instanceof Error ? error.message : 'No se pudo actualizar la conexión.');
        } finally {
            setBusy(false);
        }
    };

    return {
        connection, message, busy, changeConnection,
        syncNow: () => setRefresh((value) => value + 1),
        retry: () => {
            setMessage('');
            setConnection('checking');
            setRecheck((value) => value + 1);
        },
    };
};
