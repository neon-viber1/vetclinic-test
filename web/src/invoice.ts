// Pure invoice helpers. Amounts are integer cents; list prices are tax-inclusive.
export const VAT_PERCENT = 21;

export interface PriceItem { id: string; description: string; unitCents: number }

export const PRICE_LIST: PriceItem[] = [
  { id: 'consultation', description: 'Consultation', unitCents: 4500 },
  { id: 'vaccination', description: 'Vaccination', unitCents: 3000 },
  { id: 'blood-test', description: 'Blood test', unitCents: 6000 },
  { id: 'x-ray', description: 'X-ray', unitCents: 8500 },
];

export interface InvoiceLine { itemId: string; quantity: number }

export const lineTotal = (quantity: number, unitCents: number) => quantity * unitCents;

export function invoiceTotal(lines: InvoiceLine[]): number {
  return lines.reduce((sum, l) => {
    const item = PRICE_LIST.find((p) => p.id === l.itemId);
    return item ? sum + lineTotal(l.quantity, item.unitCents) : sum;
  }, 0);
}

// VAT already contained in a tax-inclusive total (informational only).
export const containedVat = (totalCents: number) => Math.round((totalCents * VAT_PERCENT) / (100 + VAT_PERCENT));

const eur = new Intl.NumberFormat('en-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatEur = (cents: number) => eur.format(cents / 100);
