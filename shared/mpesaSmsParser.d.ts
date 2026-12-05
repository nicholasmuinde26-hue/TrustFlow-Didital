export type MpesaDirection = 'sent' | 'received' | 'paid' | 'withdrawn' | 'airtime';

export type ParsedMpesa = {
  code: string | null;
  direction: MpesaDirection | null;
  amount: number | null;
  counterparty: string | null;
  date: string | null;
  time: string | null;
  balance: number | null;
};

export function parseMpesaSms(text: string): ParsedMpesa | null;
export function directionToEntryType(direction: MpesaDirection | null | undefined): 'income' | 'expense';

declare const _default: { parseMpesaSms: typeof parseMpesaSms; directionToEntryType: typeof directionToEntryType };
export default _default;
