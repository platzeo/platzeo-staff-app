/**
 * What a square code or something typed is. The code of a voucher is money:
 * it goes to the server in the body of a request, never in an address, a
 * route of the app or the diagnostics log.
 */

/** Twelve letters and digits without 0, O, 1 and I (web/lib/vouchers/code.ts). */
const VOUCHER = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;

/** The code of a voucher, typed or in the address of the square one; null: none. */
export function readVoucherCode(text: string): string | null {
  if (text.length > 500) return null;
  const typed = /[?&]code=([^&#]+)/.exec(text)?.[1] ?? text;
  const code = typed.replace(/%20|[\s._-]/g, '').toUpperCase();
  return VOUCHER.test(code) ? code : null;
}

/** The code of a sign-up for an event ("PZ1.…"), as the guest's mail shows it; null: none. */
export function readTicketCode(text: string): string | null {
  return /PZ1\.[\w-]{22}\.[\w-]{16}(?![\w-])/.exec(text)?.[0] ?? null;
}

/** Cents of an amount as people type it: "160", "63,50". Null: no amount. */
export function parseEuro(text: string): number | null {
  const match = /^(\d{1,5})(?:[.,](\d{1,2}))?$/.exec(text.trim());
  return match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : null;
}
