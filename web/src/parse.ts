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

export const unknownValue: Decoder<unknown> = (v) => v;
export function oneOf<const T extends readonly (string | number | boolean | null)[]>(...literals: T): Decoder<T[number]> {
  return (value) => {
    for (const literal of literals) if (literal === value) return literal;
    throw new ParseFailure('Unexpected value');
  };
}
export function either<A, B>(first: Decoder<A>, second: Decoder<B>): Decoder<A | B>;
export function either<A, B, C>(first: Decoder<A>, second: Decoder<B>, third: Decoder<C>): Decoder<A | B | C>;
export function either<A, B, C>(first: Decoder<A>, second: Decoder<B>, third?: Decoder<C>): Decoder<A | B | C> {
  return (value) => {
    try { return first(value); } catch (err) { if (!(err instanceof ParseFailure)) throw err; }
    try { return second(value); } catch (err) { if (!third || !(err instanceof ParseFailure)) throw err; }
    return third(value);
  };
}
export function both<A extends object, B extends object>(left: Decoder<A>, right: Decoder<B>): Decoder<A & B> {
  return (value) => ({ ...left(value), ...right(value) });
}
export function optional<T>(decode: Decoder<T>): Decoder<T | undefined> {
  return (value) => value === undefined ? undefined : decode(value);
}
export function dictionary<T>(decode: Decoder<T>): Decoder<Record<string, T>> {
  return (value) => fields(value, (get) => Object.fromEntries(Object.keys(Object(value)).map((key) => [key, decode(get(key))])));
}
export function record<T extends object>(schema: { [K in keyof T]: Decoder<T[K]> }): Decoder<T> {
  return (value) => fields(value, (get) => {
    const result = Object.create(null) as T;
    for (const key in schema) result[key] = schema[key](get(key));
    return result;
  });
}
