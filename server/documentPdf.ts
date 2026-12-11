import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { renderWeeklyPrint, type weeklyPrintData } from '../src/pages/documents/weeklyPrint.js';
import { renderLegacyDocument, type PrintDraft } from '../src/pages/documents/legacyPrintDocument.js';

export const documentPdf = async (kind: 'budget' | 'report', draft: PrintDraft, company = false, weekly?: ReturnType<typeof weeklyPrintData>) => {
    const folder = resolve('public/plantillas');
    const template = kind === 'budget' ? 'presupuesto.html' : 'informe.html';
    const logo = kind === 'budget' ? 'logo.jpg' : 'logo.jpeg';
    const [{ default: chromium }, { default: puppeteer }, html, picture] = await Promise.all([
        import('@sparticuz/chromium'), import('puppeteer-core'),
        readFile(resolve(folder, template), 'utf8'), readFile(resolve(folder, logo)),
    ]);
    const browser = await puppeteer.launch({
        args: chromium.args, executablePath: process.env.MYD_CHROMIUM_PATH || await chromium.executablePath(),
        headless: 'shell', timeout: 15000,
    });
    try {
        const page = await browser.newPage();
        await page.setRequestInterception(true);
        page.on('request', (request) => {
            void (request.url().startsWith('data:') ? request.continue() : request.abort());
        });
        await page.setContent(html.replace('src="' + logo + '"', 'src="data:image/jpeg;base64,' + picture.toString('base64') + '"'), {
            waitUntil: 'load', timeout: 10000,
        });
        const documentHandle = await page.evaluateHandle(() => document);
        await page.evaluate(renderLegacyDocument, documentHandle, draft, kind, company);
        if (weekly) await page.evaluate(renderWeeklyPrint, documentHandle, weekly);
        return Buffer.from(await page.pdf({ format: 'letter', printBackground: true, timeout: 15000 }));
    } finally {
        await browser.close();
    }
};
