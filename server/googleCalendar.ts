import { randomBytes } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { googleAccessToken, nonce, sha, type GoogleConfig, type GoogleSettings } from './googleOAuth.ts';

const calendarApi = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
export const calendarScope = 'https://www.googleapis.com/auth/calendar.events.owned';
const zone = 'America/Argentina/Buenos_Aires';

type DatedTask = { dueDate: string; title: string; description?: string };
interface GoogleEvent {
    id: string;
    extendedProperties?: { private?: { mydTask?: string; mydVersion?: string } };
}

export const taskCalendarEvent = (task: DatedTask, taskId: string, calendarOwner: string) => {
    const summary = 'MYD · ' + task.title;
    const description = task.description ?? '';
    return {
        summary, description,
        start: { dateTime: task.dueDate + 'T09:00:00', timeZone: zone },
        end: { dateTime: task.dueDate + 'T09:15:00', timeZone: zone },
        reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 30 }] },
        extendedProperties: { private: {
            mydOwner: calendarOwner,
            mydTask: taskId,
            mydVersion: sha(JSON.stringify([summary, description, task.dueDate])),
        } },
    };
};

const calendarRequest = (token: string, suffix: string, method = 'GET', event?: object) => fetch(calendarApi + suffix, {
    method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: event ? JSON.stringify(event) : undefined,
    signal: AbortSignal.timeout(8000),
});

const requireGoogleSuccess = (response: Response) => {
    if (!response.ok) throw new Error('Google Calendar rechazó la actualización. Revisá la conexión y volvé a sincronizar.');
};

export const reconcileCalendar = async (db: Firestore, uid: string, projectId: string, config: GoogleConfig) => {
    const connection = db.collection('calendarConnections').doc(uid);
    const lease = db.collection('calendarSyncLocks').doc(uid);
    const leaseId = nonce();
    const settings = await db.runTransaction(async (transaction) => {
        const saved = (await transaction.get(connection)).data() as GoogleSettings | undefined;
        if (!saved) return 'disconnected';
        const lock = (await transaction.get(lease)).data();
        if (lock && lock.until > Date.now()) return 'busy';
        transaction.set(lease, { leaseId, until: Date.now() + 120_000 });
        return saved;
    });
    if (typeof settings === 'string') return settings;
    const deadline = Date.now() + 55_000;
    const checkDeadline = () => {
        if (Date.now() > deadline) throw new Error('La sincronización quedó parcial. Volvé a sincronizar para completar las tareas restantes.');
    };

    try {
        const calendarOwner = sha(projectId + '/' + uid);
        const accessToken = await googleAccessToken(config, settings);
        const [snapshot, owners] = await Promise.all([
            db.collection('tasks').where('userId', '==', uid).get(),
            db.collection('employees').where('userId', '==', uid).where('isOwner', '==', true).get(),
        ]);
        const ownerIds = new Set(owners.docs.map((employee) => employee.id));
        const tasks = new Map(snapshot.docs.filter((document) => {
            const { status, dueDate, title, employeeId } = document.data();
            return status !== 'completed' && typeof title === 'string' && typeof dueDate === 'string'
                && (!employeeId || ownerIds.has(employeeId))
                && /^\d{4}-\d{2}-\d{2}$/.test(dueDate)
                && new Date(dueDate + 'T00:00:00Z').toJSON()?.slice(0, 10) === dueDate;
        }).map((document) => [document.id, document.data() as DatedTask]));

        const existing = new Map<string, GoogleEvent>();
        const extra: GoogleEvent[] = [];
        let pageToken: string | undefined;
        do {
            checkDeadline();
            const query = new URLSearchParams({ privateExtendedProperty: 'mydOwner=' + calendarOwner, maxResults: '250' });
            if (pageToken) query.set('pageToken', pageToken);
            const response = await calendarRequest(accessToken, '?' + query);
            requireGoogleSuccess(response);
            const page = await response.json() as { items?: GoogleEvent[]; nextPageToken?: string };
            for (const event of page.items ?? []) {
                const taskId = event.extendedProperties?.private?.mydTask;
                if (!taskId || existing.has(taskId)) extra.push(event);
                else existing.set(taskId, event);
            }
            pageToken = page.nextPageToken;
        } while (pageToken);

        for (const event of existing.values()) {
            const taskId = event.extendedProperties?.private?.mydTask;
            if (!taskId || !tasks.has(taskId)) extra.push(event);
        }
        for (const event of extra) {
            checkDeadline();
            const response = await calendarRequest(accessToken, '/' + encodeURIComponent(event.id), 'DELETE');
            if (![404, 410].includes(response.status)) requireGoogleSuccess(response);
        }
        for (const [id, task] of tasks) {
            checkDeadline();
            const event = taskCalendarEvent(task, id, calendarOwner);
            const old = existing.get(id);
            if (old?.extendedProperties?.private?.mydVersion === event.extendedProperties.private.mydVersion) continue;
            if (old) {
                const patched = await calendarRequest(accessToken, '/' + encodeURIComponent(old.id), 'PATCH', event);
                if (![404, 410].includes(patched.status)) {
                    requireGoogleSuccess(patched);
                    continue;
                }
            }
            const eventId = sha(calendarOwner + '/' + id);
            let created = await calendarRequest(accessToken, '', 'POST', { ...event, id: eventId });
            if (created.status === 409) {
                // Google conserva las IDs eliminadas. Una tarea reabierta puede necesitar una ID nueva.
                created = await calendarRequest(accessToken, '', 'POST', { ...event, id: randomBytes(24).toString('hex') });
            }
            requireGoogleSuccess(created);
        }
        return 'connected';
    } finally {
        await db.runTransaction(async (transaction) => {
            if ((await transaction.get(lease)).data()?.leaseId === leaseId) transaction.delete(lease);
        });
    }
};
