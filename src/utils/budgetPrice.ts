export const parseBudgetPrice = (value: string): number | undefined => {
    const text = value.trim().replace(/^(?:ARS\s*)?\$?\s*/i, '');
    const groupedOrDecimalComma = /^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{1,2})?$/;
    const plainDecimal = /^\d+\.\d{1,2}$/;
    if (!groupedOrDecimalComma.test(text) && !plainDecimal.test(text)) return undefined;
    const amount = Number(plainDecimal.test(text) ? text : text.replaceAll('.', '').replace(',', '.'));
    return Number.isSafeInteger(Math.round(amount * 100)) ? amount : undefined;
};
