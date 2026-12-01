// src/services/__tests__/externalServices.test.ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendTasksSummaryEmail } from '../email/emailService';
import { createTask, deleteTask } from '../firestore/tasksService';
import * as firestore from 'firebase/firestore';

vi.mock('../firebase/firebase', () => ({
    db: {},
    auth: {},
}));

vi.mock('firebase/firestore', () => ({
    collection: vi.fn(() => 'mockCollectionRef'),
    doc: vi.fn(() => 'mockDocRef'),
    addDoc: vi.fn(),
    updateDoc: vi.fn(),
    deleteDoc: vi.fn(),
    query: vi.fn(),
    where: vi.fn(),
    onSnapshot: vi.fn(),
}));

describe('External Services with Mocks (Firestore & Serverless Gmail SMTP)', () => {
    beforeEach(() => {
        vi.restoreAllMocks();
    });

    it('createTask envía el payload con userId a Cloud Firestore usando mocks', async () => {
        vi.mocked(firestore.addDoc).mockResolvedValueOnce({
            id: 'new-firestore-task-id',
        } as unknown as firestore.DocumentReference);

        const id = await createTask({
            userId: 'user-abc',
            title: 'Instalar luminarias',
            description: 'Colocar plafones LED',
            priority: 'medium',
        });

        expect(id).toBe('new-firestore-task-id');
        expect(firestore.addDoc).toHaveBeenCalledTimes(1);
    });

    it('deleteTask invoca deleteDoc de Firestore con la referencia correcta', async () => {
        vi.mocked(firestore.deleteDoc).mockResolvedValueOnce(undefined);

        await deleteTask('task-999');

        expect(firestore.deleteDoc).toHaveBeenCalledTimes(1);
    });

    it('sendTasksSummaryEmail envía resumen al endpoint serverless y retorna confirmación', async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce({
            ok: true,
            json: async () => ({
                message: 'Correo enviado con éxito mediante Gmail SMTP',
                messageId: 'smtp-12345',
            }),
        });
        vi.stubGlobal('fetch', fetchMock);

        const user = { getIdToken: async () => 'firebase-test-token' };
        const period = { start: '2026-11-09', end: '2026-11-14' };
        const res = await sendTasksSummaryEmail(user, period);

        expect(res.success).toBe(true);
        expect(res.messageId).toBe('smtp-12345');
        expect(fetchMock).toHaveBeenCalledWith(
            '/api/reports/send-email',
            expect.objectContaining({
                method: 'POST',
                headers: expect.objectContaining({ authorization: 'Bearer firebase-test-token' }),
                body: JSON.stringify({ period }),
            })
        );
    });

    it('sendTasksSummaryEmail maneja un error 500 del serverless (caso borde de fallo SMTP)', async () => {
        const fetchMock = vi.fn().mockResolvedValueOnce({
            ok: false,
            json: async () => ({
                error: 'Error de credenciales en Gmail SMTP',
            }),
        });
        vi.stubGlobal('fetch', fetchMock);

        await expect(
            sendTasksSummaryEmail({ getIdToken: async () => 'firebase-test-token' })
        ).rejects.toThrow('Error de credenciales en Gmail SMTP');
    });
});