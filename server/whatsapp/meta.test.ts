import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { incomingMessages, signedByMeta } from './meta.js';

describe('webhook de WhatsApp', () => {
    it('valida la firma sobre los bytes enviados por Meta', () => {
        const body = Buffer.from('{ "object": "whatsapp_business_account" }');
        const signature = 'sha256=' + createHmac('sha256', 'test-key').update(body).digest('hex');
        expect(signedByMeta(body, signature, 'test-key')).toBe(true);
        expect(signedByMeta(Buffer.from(JSON.stringify(JSON.parse(body.toString()))), signature, 'test-key')).toBe(false);
        expect(signedByMeta(body, [signature], 'test-key')).toBe(false);
    });

    it('ignora otros números de negocio y estados de entrega', () => {
        const message = { id: 'test-id', from: '5493511111111', type: 'interactive',
            interactive: { button_reply: { id: 'confirmar_123' } } };
        const payload = { object: 'whatsapp_business_account', entry: [{ changes: [
            { field: 'messages', value: { metadata: { phone_number_id: '111' }, messages: [message] } },
            { field: 'messages', value: { metadata: { phone_number_id: '000' }, messages: [message] } },
            { field: 'messages', value: { metadata: { phone_number_id: '111' }, statuses: [{ id: 'test-id' }] } },
        ] }] };
        expect(incomingMessages(payload, '111')).toEqual([{ id: message.id, from: message.from, text: 'confirmar_123' }]);
        expect(incomingMessages({ object: 'page', entry: payload.entry }, '111')).toEqual([]);
    });
});
