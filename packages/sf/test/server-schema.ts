// A small JSON Schema checker for docs/factory-control-api.schema.json (no dependencies). It supports exactly the
// keywords that file uses: $ref (local), type (name or list), enum, properties, required, items and
// additionalProperties (a schema). Unknown keywords are ignored; extra object properties are allowed.

type Schema = Record<string, any>;

const typeOf = (v: unknown): string =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v;
const isType = (v: unknown, t: string): boolean =>
  t === 'number' ? typeof v === 'number' && Number.isFinite(v) : typeOf(v) === t;

export function validate(root: Schema, schema: Schema, value: unknown, at = '$'): string[] {
  if (schema.$ref) {
    const target = String(schema.$ref)
      .replace(/^#\//, '')
      .split('/')
      .reduce<any>((o, k) => o?.[k], root);
    if (!target) return [`${at}: unresolved ${schema.$ref}`];
    return validate(root, target, value, at);
  }
  const errs: string[] = [];
  if (schema.type) {
    const ts: string[] = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!ts.some((t) => isType(value, t))) return [`${at}: expected ${ts.join('|')}, got ${typeOf(value)}`];
  }
  if (schema.enum && !schema.enum.includes(value)) errs.push(`${at}: ${JSON.stringify(value)} not in enum`);
  if (Array.isArray(value) && schema.items)
    value.forEach((v, i) => errs.push(...validate(root, schema.items, v, `${at}[${i}]`)));
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const obj = value as Record<string, unknown>;
    for (const k of schema.required ?? []) if (!(k in obj)) errs.push(`${at}: missing "${k}"`);
    for (const [k, s] of Object.entries<Schema>(schema.properties ?? {}))
      if (k in obj) errs.push(...validate(root, s, obj[k], `${at}.${k}`));
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object')
      for (const [k, v] of Object.entries(obj))
        if (!(k in (schema.properties ?? {})))
          errs.push(...validate(root, schema.additionalProperties, v, `${at}.${k}`));
  }
  return errs;
}
