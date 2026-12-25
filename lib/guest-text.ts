/**
 * What staff type into the one field "Gast" while the phone is at their ear:
 * a name, a number, or both ("Anna Schmidt 0611 12345"). Same rules as
 * web/lib/guest-text.ts and splitName in web/lib/import/values.ts.
 */
export function splitGuestText(text: string): { name: string; phone: string } {
  const value = text.trim().replace(/\s+/g, ' ');
  const match = /(?:^|\s)((?:\+|\(?0|\d)[\d\s()/.-]*)(?=\s|$)/.exec(value);
  if (!match || match[1].replace(/\D/g, '').length < 3) return { name: value, phone: '' };
  const name = `${value.slice(0, match.index)} ${value.slice(match.index + match[0].length)}`;
  return { name: name.trim().replace(/\s+/g, ' ').replace(/,$/, ''), phone: match[1].trim() };
}

/** "+49 151 …" and "0151 …" are the same number. */
export const samePhone = (a: string, b: string) => {
  const key = (phone: string) => phone.replace(/[^\d+]/g, '').replace(/^(?:\+|00)49/, '0');
  return key(a) === key(b);
};

const SALUTATION = /^(?:herrn?|frau|fr\.|hr\.|mr\.?|mrs\.?|ms\.?|mme|familie|fam\.)\s+/i;
/** Belongs to the last name: "Ludwig van Beethoven". */
const PARTICLE = /^(?:von|vom|van|zu|zur|zum|de|del|della|der|den|di|da|dos|du|le|la|el|al|ten|ter|bin|ben|abu|freiherr|graf|st\.)$/i;

export function splitName(text: string): { firstName: string; lastName: string } {
  const value = text.trim().replace(/\s+/g, ' ').replace(SALUTATION, '');
  const comma = /^([^,]+),\s*([^,]+)$/.exec(value);
  if (comma) return { firstName: comma[2].trim(), lastName: comma[1].trim() };
  const words = value.split(' ');
  if (words.length === 1) return { firstName: value, lastName: '' };
  let at = words.length - 1;
  while (at > 1 && PARTICLE.test(words[at - 1])) at--;
  return { firstName: words.slice(0, at).join(' '), lastName: words.slice(at).join(' ') };
}
