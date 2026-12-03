import type { IncomingMessage, ServerResponse } from 'node:http';
import { ApiError, firebaseAdmin } from '../../server/firebaseAdmin.js';
import { handleWhatsApp } from '../../server/whatsapp/conversation.js';
import { incomingMessages, secretMatch, signedByMeta, whatsappConfig } from '../../server/whatsapp/meta.js';

export const config = { api: { bodyParser: false } };

async function rawBody(req: IncomingMessage) {
    const parts: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of req) {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytes += buffer.length;
        if (bytes > 1024 * 1024) throw new ApiError('Payload demasiado grande.', 413);
        parts.push(buffer);
    }
    return Buffer.concat(parts);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
    const settings = whatsappConfig();
    if (!settings) return res.writeHead(503).end();
    if (req.method === 'GET') {
        const params = new URL(req.url ?? '/', 'https://localhost').searchParams;
        if (params.get('hub.mode') !== 'subscribe' || !secretMatch(params.get('hub.verify_token') ?? '', settings.verifyToken)) {
            return res.writeHead(403).end();
        }
        return res.writeHead(200, { 'content-type': 'text/plain' }).end(params.get('hub.challenge') ?? '');
    }
    if (req.method !== 'POST') return res.writeHead(405).end();
    try {
        const body = await rawBody(req);
        if (!signedByMeta(body, req.headers['x-hub-signature-256'], settings.appSecret)) return res.writeHead(401).end();
        let payload: unknown;
        try {
            payload = JSON.parse(body.toString('utf8'));
        } catch {
            return res.writeHead(400).end();
        }
        const messages = incomingMessages(payload, settings.phoneId);
        if (messages.length) {
            const { db, projectId } = firebaseAdmin();
            for (const message of messages) await handleWhatsApp(db, settings, message, projectId);
        }
        return res.writeHead(200).end();
    } catch (error) {
        return res.writeHead(error instanceof ApiError ? error.status : 500).end();
    }
}
