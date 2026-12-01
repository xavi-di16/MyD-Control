// src/services/firestore/worksService.ts
import {
    collection,
    addDoc,
    updateDoc,
    deleteDoc,
    doc,
    query,
    where,
    onSnapshot,
    writeBatch,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase/firebase';
import type { Work, WorkStatus } from '../../types';
import { mapPosition } from '../../utils/coordinates';
import { prepareWorkPayment, subscribeToMovements, type WorkPaymentInput } from './financeService';

const WORKS_COLLECTION = 'works';

export interface CreateWorkInput {
    userId: string;
    name: string;
    client: string;
    description: string;
    address: string;
    locality?: string;
    siteId?: string;
    locationApproximate?: boolean;
    latitude: number | null;
    longitude: number | null;
    agreedBudget: number;
    collectedAmount: number;
    estimatedCosts: number;
    status: WorkStatus;
    startDate: string;
    estimatedEndDate?: string;
}

export const subscribeToWorks = (
    userId: string,
    onData: (works: Work[]) => void,
    onError: (error: Error) => void
): Unsubscribe => {
    const q = query(collection(db, WORKS_COLLECTION), where('userId', '==', userId));

    let works: Work[] | undefined;
    let payments: Map<string, number> | undefined;
    const publish = () => {
        if (works && payments) {
            onData(works.map((work) => ({
                ...work, collectedAmount: (work.legacyCollectedAmount ?? 0) + (payments?.get(work.id) ?? 0),
            })));
        }
    };
    const stopWorks = onSnapshot(
        q,
        (snapshot) => {
            const items: Work[] = snapshot.docs.map((docSnap) => {
                const data = docSnap.data();
                const position = mapPosition(data.latitude, data.longitude);
                return {
                    id: docSnap.id,
                    userId: data.userId,
                    name: data.name,
                    client: data.client || '',
                    description: data.description || '',
                    address: data.address || '',
                    locality: data.locality || '',
                    siteId: data.siteId || undefined,
                    locationApproximate: data.locationApproximate === true,
                    latitude: position?.[0] ?? null,
                    longitude: position?.[1] ?? null,
                    agreedBudget: Number(data.agreedBudget) || 0,
                    collectedAmount: Number(data.collectedAmount) || 0,
                    legacyCollectedAmount: Number(data.collectedAmount) || 0,
                    estimatedCosts: Number(data.estimatedCosts) || 0,
                    status: (data.status as WorkStatus) || 'active',
                    startDate: data.startDate || new Date().toISOString().slice(0, 10),
                    estimatedEndDate: data.estimatedEndDate || undefined,
                    createdAt: data.createdAt || new Date().toISOString(),
                };
            });
            items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
            works = items;
            publish();
        },
        onError
    );
    const stopPayments = subscribeToMovements(userId, (movements) => {
        payments = new Map();
        for (const movement of movements) {
            if (movement.workId && movement.type === 'income' && movement.account === 'myd') {
                payments.set(movement.workId, (payments.get(movement.workId) ?? 0) + movement.amount);
            }
        }
        publish();
    }, onError, { workPayments: true });
    return () => { stopWorks(); stopPayments(); };
};

export const createWork = async (input: CreateWorkInput, groupMembers: string[] = []): Promise<string> => {
    const position = mapPosition(input.latitude, input.longitude);
    if (!position) throw new Error('Marcá la ubicación de la obra en el mapa.');
    const data = {
        ...input,
        name: input.name.trim(),
        client: input.client.trim(),
        description: input.description.trim(),
        address: input.address.trim(),
        locality: input.locality?.trim() ?? '',
        latitude: position[0],
        longitude: position[1],
        agreedBudget: Number(input.agreedBudget) || 0,
        collectedAmount: Number(input.collectedAmount) || 0,
        estimatedCosts: Number(input.estimatedCosts) || 0,
        estimatedEndDate: input.estimatedEndDate ?? '',
        createdAt: new Date().toISOString(),
    };
    const works = collection(db, WORKS_COLLECTION);
    if (!input.siteId || !groupMembers.length) return (await addDoc(works, data)).id;
    const docRef = doc(works);
    const batch = writeBatch(db);
    batch.set(docRef, data);
    for (const id of groupMembers) batch.update(doc(works, id), { siteId: input.siteId });
    await batch.commit();
    return docRef.id;
};

export const updateWork = async (
    workId: string,
    updates: Partial<Omit<Work, 'id' | 'userId' | 'createdAt'>>
): Promise<void> => {
    await updateDoc(doc(db, WORKS_COLLECTION, workId), updates);
};

export const saveDocumentAmounts = async (
    workId: string,
    agreedBudget: number | undefined,
    payment?: Omit<WorkPaymentInput, 'workId' | 'paymentScope'>,
) => {
    const batch = writeBatch(db);
    if (agreedBudget !== undefined) batch.update(doc(db, WORKS_COLLECTION, workId), { agreedBudget });
    if (payment) {
        const { ref, data } = prepareWorkPayment({ ...payment, workId, paymentScope: 'job' });
        batch.set(ref, data, { merge: true });
    }
    await batch.commit();
};

export const deleteWork = async (workId: string, remainingJobs: Work[] = [], site?: Work): Promise<void> => {
    const works = collection(db, WORKS_COLLECTION);
    if (site?.id !== workId || !remainingJobs.length) {
        await deleteDoc(doc(works, workId));
        return;
    }
    const batch = writeBatch(db);
    const siteId = remainingJobs[0].id;
    const { address, locality, latitude, longitude, locationApproximate } = site;
    batch.update(doc(works, siteId), {
        address, locality: locality ?? '', latitude, longitude, locationApproximate: locationApproximate ?? false, siteId,
    });
    for (const job of remainingJobs.slice(1)) batch.update(doc(works, job.id), { siteId });
    batch.delete(doc(works, workId));
    await batch.commit();
};

export const updateSiteLocation = async (siteId: string, members: string[], location: Pick<CreateWorkInput,
    'address' | 'locality' | 'latitude' | 'longitude' | 'locationApproximate'>) => {
    const batch = writeBatch(db);
    for (const id of members) {
        batch.update(doc(db, WORKS_COLLECTION, id), { ...location, siteId });
    }
    await batch.commit();
};

export const groupExistingWorks = async (siteId: string, members: string[]) => {
    const batch = writeBatch(db);
    for (const id of new Set(members)) batch.update(doc(db, WORKS_COLLECTION, id), { siteId });
    await batch.commit();
};
