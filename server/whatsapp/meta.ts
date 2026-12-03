import { createHmac, timingSafeEqual } from 'node:crypto';
import { ApiError } from '../firebaseAdmin.js';

export const whatsappConfig = () => {
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
    const token = process.env.WHATSAPP_ACCESS_TOKEN;
    const appSecret = process.env.WHATSAPP_APP_SECRET;
    const verifyToken = process.env.WHATSAPP_VERIFY_TOKEN;
    const publicNumber = process.env.WHATSAPP_PUBLIC_NUMBER?.replace(/\D/g, '');
    const version = process.env.WHATSAPP_GRAPH_VERSION ?? 'v23.0';
    if (!phoneId || !/^\d+$/.test(phoneId) || !token || !appSecret || !verifyToken || !/^v\d+\.\d+$/.test(version)) return null;
    return { phoneId, token, appSecret, verifyToken, publicNumber, base: 'https://graph.facebook.com/' + version + '/' };
};

export type WhatsAppConfig = NonNullable<ReturnType<typeof whatsappConfig>>;
export type Reply = { text: string; confirmation?: string };

export const secretMatch = (a: string, b: string) => {
    const candidate = Buffer.from(a);
    const expected = Buffer.from(b);
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
};

export const signedByMeta = (body: Buffer, header: unknown, secret: string) =>
    typeof header === 'string' && secretMatch(header, 'sha256=' + createHmac('sha256', secret).update(body).digest('hex'));

export type ChatMessage = {
    id: string;
    from: string;
    text: string;
    location?: { latitude: unknown; longitude: unknown };
    media?: { id: string; filename: string };
};

export function incomingMessages(payload: unknown, phoneId: string) {
    const event = payload as { object?: string; entry?: { changes?: { field?: string; value?: {
        metadata?: { phone_number_id?: string }; messages?: {
            id?: string; from?: string; type?: string; text?: { body?: string }; location?: ChatMessage['location'];
            interactive?: { button_reply?: { id?: string } }; document?: { id?: string; filename?: string }; image?: { id?: string };
        }[];
    } }[] }[] } | null;
    const messages: ChatMessage[] = [];
    if (event?.object !== 'whatsapp_business_account' || !Array.isArray(event.entry)) return messages;
    for (const entry of event.entry) {
        if (!Array.isArray(entry?.changes)) continue;
        for (const change of entry.changes) {
            const data = change?.value;
            if (change?.field !== 'messages' || data?.metadata?.phone_number_id !== phoneId || !Array.isArray(data.messages)) continue;
            for (const item of data.messages) {
                if (!item?.id || typeof item.id !== 'string' || item.id.length > 256
                    || typeof item.from !== 'string' || !/^\d{7,16}$/.test(item.from)) continue;
                const value = item.type === 'text' ? item.text?.body : item.interactive?.button_reply?.id;
                const media = item.type === 'document' ? item.document : item.type === 'image' ? item.image : undefined;
                messages.push({
                    id: item.id, from: item.from, text: typeof value === 'string' ? value.trim().slice(0, 4000) : '',
                    ...(item.type === 'location' && { location: item.location }),
                    ...(media?.id && /^\d{1,40}$/.test(media.id) && { media: { id: media.id, filename: item.document?.filename ?? '' } }),
                });
            }
        }
    }
    return messages;
}

export const sendWhatsApp = async (config: WhatsAppConfig, to: string, reply: Reply) => {
    const response = await fetch(config.base + config.phoneId + '/messages', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + config.token, 'content-type': 'application/json' },
        body: JSON.stringify({
            messaging_product: 'whatsapp', to, type: reply.confirmation ? 'interactive' : 'text',
            ...(reply.confirmation ? { interactive: {
                type: 'button', body: { text: reply.text.slice(0, 1024) }, action: {
                    buttons: ['Confirmar', 'Cancelar'].map((title) => ({ type: 'reply', reply: { id: title.toLowerCase() + '_' + reply.confirmation, title } })),
                },
            } } : { text: { body: reply.text.slice(0, 4096) } }),
        }),
        signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new ApiError('Meta no pudo entregar la respuesta.', 502);
};

export const supportedFiles = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' } as const;
export type SupportedFile = keyof typeof supportedFiles;
const maxSize = 10 * 1024 * 1024;

export const downloadWhatsApp = async (config: WhatsAppConfig, id: string) => {
    const request = (url: string) => fetch(url, {
        headers: { authorization: 'Bearer ' + config.token },
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
    });
    const metadata = await request(config.base + id + '?phone_number_id=' + config.phoneId);
    if (!metadata.ok) throw new ApiError('El archivo ya no está disponible. Volvé a enviarlo.', 404);
    const { url, mime_type: mime, file_size: size } = await metadata.json() as { url: string; mime_type: SupportedFile; file_size: number };
    if (!Object.hasOwn(supportedFiles, mime) || !(size > 0 && size <= maxSize)) {
        throw new ApiError('Enviá un PDF, JPEG o PNG de hasta 10 MB.', 400);
    }
    const download = new URL(url);
    if (download.protocol !== 'https:' || !/^(?:lookaside\.fbsbx\.com|[\w-]+\.fbcdn\.net)$/.test(download.hostname)) {
        throw new ApiError('Meta devolvió una dirección de archivo inesperada.', 502);
    }
    const response = await request(download.href);
    if (!response.ok || !response.body) throw new ApiError('No pudimos descargar el archivo de WhatsApp.', 502);
    const parts: Uint8Array[] = [];
    let length = 0;
    const reader = response.body.getReader();
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.length;
            if (length > maxSize) throw new ApiError('El archivo supera el máximo de 10 MB.', 400);
            parts.push(value);
        }
    } finally {
        await reader.cancel().catch(() => {});
    }
    const bytes = Buffer.concat(parts);
    const valid = mime === 'application/pdf' ? bytes.subarray(0, 5).toString() === '%PDF-'
        : mime === 'image/png' ? bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
            : bytes.subarray(0, 3).toString('hex') === 'ffd8ff';
    if (!valid) throw new ApiError('El contenido no coincide con el tipo de archivo.', 400);
    return { bytes, mime, extension: supportedFiles[mime] };
};
