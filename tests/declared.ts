// Core refuses a call or an answer that applet.json does not declare, so the tests' stand-in for Core does too.
import { readFileSync } from "node:fs";

interface Schema { type?: string | string[]; properties?: Record<string, Schema>; required?: string[]; additionalProperties?: boolean | Schema; items?: Schema; enum?: unknown[]; maxItems?: number; maxLength?: number }
const methods: { name: string; paramsSchema: Schema; returnsSchema: Schema }[] = JSON.parse(readFileSync("applet.json", "utf8")).methods;
const typeOf = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);

function check(at: string, schema: Schema, v: unknown): void {
  const types = schema.type === undefined ? null : [schema.type].flat();
  const type = typeOf(v);
  const refuse = (why: string): never => { throw new Error(`${at}: ${why}, which applet.json does not allow`); };
  if (types && !types.includes(type) && !(types.includes("integer") && Number.isInteger(v))) refuse(`is ${type}`);
  if (schema.enum && !schema.enum.includes(v)) refuse(`is ${JSON.stringify(v)}`);
  if (typeof v === "string" && v.length > (schema.maxLength ?? Infinity)) refuse(`has ${v.length} characters`);
  if (Array.isArray(v)) {
    if (v.length > (schema.maxItems ?? Infinity)) refuse(`has ${v.length} items`);
    if (schema.items) v.forEach((item, i) => check(`${at}[${i}]`, schema.items!, item));
  } else if (type === "object") {
    const given = v as Record<string, unknown>;
    for (const key of schema.required ?? []) if (!(key in given)) refuse(`has no "${key}"`);
    for (const [key, value] of Object.entries(given)) {
      const known = schema.properties?.[key];
      if (known) check(`${at}.${key}`, known, value);
      else if (schema.additionalProperties === false) refuse(`has "${key}"`);
    }
  }
}

/** Answers `name` with `answer`, as Core would: both ways only what is declared. */
export async function asDeclared<T>(name: string, params: unknown, answer: (params: any) => T | Promise<T>): Promise<T> {
  const method = methods.find((m) => m.name === name);
  if (!method) throw new Error(`${name} is not declared in applet.json`);
  const plain = (v: unknown) => (v === undefined ? {} : JSON.parse(JSON.stringify(v)));
  check(`${name} params`, method.paramsSchema, plain(params));
  const answered = await answer(plain(params));
  const result = plain(answered);
  // A stand-in that gives no answer of its own says nothing about it.
  if (answered && Object.getPrototypeOf(answered) === Object.prototype) check(`${name} result`, method.returnsSchema, result);
  return result as T;
}
