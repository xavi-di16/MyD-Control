import type { User } from 'firebase/auth';
import { maxWorkFileBytes, type WorkFile } from './workFileTypes';

const request = async (user: User, action: string, input: Record<string, unknown> = {}, signal?: AbortSignal) => {
    const response = await fetch('/api/works/files', {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + await user.getIdToken() },
        body: JSON.stringify({ ...input, action }), signal,
    });
    if (!response.ok) {
        const result = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(result?.error || 'No se pudo completar la operación del archivo.');
    }
    return response;
};

export const fileAction = async (user: User, action: string, input?: Record<string, unknown>, signal?: AbortSignal) =>
    (await request(user, action, input, signal)).json() as Promise<{ files?: WorkFile[]; file?: WorkFile }>;

export const filePreview = async (user: User, id: string, kind?: 'budget' | 'technical', signal?: AbortSignal) =>
    (await request(user, 'view', { id, kind }, signal)).blob();

export async function encodeWorkFile(file: File) {
    let content: Blob = file;
    if (file.size > maxWorkFileBytes && file.type.startsWith('image/')) {
        try {
            const picture = await createImageBitmap(file);
            try {
                const ratio = Math.min(1, 2000 / Math.max(picture.width, picture.height));
                const canvas = document.createElement('canvas');
                canvas.width = Math.max(1, Math.round(picture.width * ratio));
                canvas.height = Math.max(1, Math.round(picture.height * ratio));
                const context = canvas.getContext('2d');
                if (context) {
                    context.fillStyle = 'white';
                    context.fillRect(0, 0, canvas.width, canvas.height);
                    context.drawImage(picture, 0, 0, canvas.width, canvas.height);
                    content = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob ?? file), 'image/jpeg', .85));
                }
            } finally { picture.close(); }
        } catch { /* La validación de tamaño informa si la foto requiere otro formato. */ }
    }
    if (!content.size || content.size > maxWorkFileBytes) throw new Error('Elegí un archivo de hasta 3 MB.');
    return new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.onerror = () => reject(new Error('No pudimos leer el archivo.'));
        reader.readAsDataURL(content);
    });
}
