// Small decoders for JSON values. They create typed values only after checking
// every field the caller will use; unknown extras stay outside the contract.
export class ParseFailure extends Error {}
export type Decoder<T> = (value: unknown) => T;
export const string: Decoder<string> = (v) => {
  if (typeof v !== 'string') throw new ParseFailure('Expected text');
  return v;
};
export const number: Decoder<number> = (v) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new ParseFailure('Expected a finite number');
  return v;
};
export const boolean: Decoder<boolean> = (v) => {
  if (typeof v !== 'boolean') throw new ParseFailure('Expected true or false');
  return v;
};
export function nullable<T>(decode: Decoder<T>): Decoder<T | null> {
  return (v) => v === null ? null : decode(v);
}
export function list<T>(decode: Decoder<T>): Decoder<T[]> {
  return (v) => {
    if (!Array.isArray(v)) throw new ParseFailure('Expected a list');
    return v.map((entry: unknown) => decode(entry));
  };
}
export function fields<T>(v: unknown, decode: (get: (key: string) => unknown) => T): T {
  if (typeof v !== 'object' || !v || Array.isArray(v)) throw new ParseFailure('Expected a record');
  return decode((key) => Object.getOwnPropertyDescriptor(v, key)?.value);
}
export const localized = (v: unknown) => fields(v, (get) => ({ ar: string(get('ar')), en: string(get('en')) }));
export const localizedOrText = (v: unknown) => typeof v === 'string' ? v : localized(v);
