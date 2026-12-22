import { Problem, type ProblemField } from './problem.js';

// Form definitions and the values recorded against them. The shapes follow
// the Field, Group, Values and Row schemas in apps/tracker/docs/openapi.json.

export const SCALAR_KINDS = [
  'text',
  'textarea',
  'email',
  'time',
  'tel',
  'url',
  'number',
  'money',
  'percent',
  'date',
  'checkbox',
  'choice',
  'link',
  'file',
  'calculation',
] as const;
export type ScalarKind = (typeof SCALAR_KINDS)[number];
export const CURRENCIES = ['GHS', 'USD', 'EUR', 'GBP', 'NGN'] as const;
export type Currency = (typeof CURRENCIES)[number];
export const FORMULA_MODES = ['multiply', 'percent', 'sum', 'sumProduct'];
export type Formula = {
  mode: 'multiply' | 'percent' | 'sum' | 'sumProduct';
  left: string;
  right?: string;
  group?: string;
};
export type ShowWhen = { source: string; equals: string };
type Common = {
  id: string;
  label: string;
  required: boolean;
  showWhen?: ShowWhen;
};
export type FieldDef = Common & {
  kind: ScalarKind;
  options?: string[];
  unit?: Currency;
  formula?: Formula;
  due?: boolean;
};
export type GroupDef = Common & {
  kind: 'group';
  children: FieldDef[];
};
export type Definition = (FieldDef | GroupDef)[];
export type Scalar = string | boolean;
export type Row = { rowId: string; values: Record<string, Scalar> };
export type Values = Record<string, Scalar | Row[]>;

const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const NUMBER = /^-?(0|[1-9][0-9]{0,14})(\.[0-9]{1,6})?$/;
const TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const REFERENCE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,199}$/;
const NUMERIC: string[] = ['number', 'money', 'percent'];
// Kinds a group row may hold. Calculations work across rows, not inside one.
const ROW_KINDS: string[] = SCALAR_KINDS.filter(
  (kind) => kind !== 'calculation',
);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function invalid(errors: ProblemField[]): never {
  throw new Problem(
    422,
    'VALIDATION_FAILED',
    'Some fields need attention.',
    errors,
  );
}

function field(
  raw: unknown,
  pointer: string,
  errors: ProblemField[],
  allowGroup: boolean,
): FieldDef | GroupDef | undefined {
  if (!isObject(raw)) {
    errors.push({ pointer, code: 'isObject' });
    return undefined;
  }
  const allowed = new Set(['id', 'label', 'required', 'kind', 'showWhen']);
  const { id, required, kind } = raw;
  const label = typeof raw.label === 'string' ? raw.label.trim() : raw.label;
  if (typeof id !== 'string' || !ID.test(id))
    errors.push({ pointer: `${pointer}/id`, code: 'matches' });
  if (typeof label !== 'string' || !label || label.length > 160)
    errors.push({ pointer: `${pointer}/label`, code: 'length' });
  if (typeof required !== 'boolean')
    errors.push({ pointer: `${pointer}/required`, code: 'isBoolean' });
  const common: Common = {
    id: id as string,
    label: label as string,
    required: required as boolean,
  };
  if (raw.showWhen !== undefined) {
    const rule = raw.showWhen;
    if (
      !isObject(rule) ||
      typeof rule.source !== 'string' ||
      typeof rule.equals !== 'string' ||
      rule.equals.length > 160 ||
      Object.keys(rule).some((key) => key !== 'source' && key !== 'equals')
    )
      errors.push({ pointer: `${pointer}/showWhen`, code: 'showWhen' });
    else common.showWhen = { source: rule.source, equals: rule.equals };
  }
  let result: FieldDef | GroupDef | undefined;
  if (kind === 'group' && allowGroup) {
    allowed.add('children');
    const children = raw.children;
    if (
      !Array.isArray(children) ||
      children.length < 1 ||
      children.length > 25
    ) {
      errors.push({ pointer: `${pointer}/children`, code: 'arraySize' });
    } else {
      const parsed = children.map((child, index) =>
        field(child, `${pointer}/children/${index}`, errors, false),
      );
      unique(parsed, `${pointer}/children`, errors);
      conditions(parsed, `${pointer}/children`, errors);
      result = { ...common, kind: 'group', children: parsed as FieldDef[] };
    }
  } else if (
    typeof kind === 'string' &&
    (allowGroup ? (SCALAR_KINDS as readonly string[]) : ROW_KINDS).includes(
      kind,
    )
  ) {
    const def: FieldDef = { ...common, kind: kind as ScalarKind };
    result = def;
    if (kind === 'choice') {
      allowed.add('options');
      const options = raw.options;
      if (
        !Array.isArray(options) ||
        options.length < 1 ||
        options.length > 100 ||
        options.some(
          (option) =>
            typeof option !== 'string' ||
            !option.trim() ||
            option.trim().length > 160,
        )
      )
        errors.push({ pointer: `${pointer}/options`, code: 'options' });
      else {
        const trimmed = options.map((option: string) => option.trim());
        if (new Set(trimmed).size !== trimmed.length)
          errors.push({ pointer: `${pointer}/options`, code: 'unique' });
        def.options = trimmed;
      }
    }
    if (kind === 'money' || kind === 'calculation') {
      allowed.add('unit');
      if (raw.unit !== undefined) {
        if (CURRENCIES.includes(raw.unit as Currency))
          def.unit = raw.unit as Currency;
        else errors.push({ pointer: `${pointer}/unit`, code: 'isIn' });
      }
    }
    if (kind === 'date') {
      allowed.add('due');
      if (raw.due !== undefined) {
        if (typeof raw.due === 'boolean') def.due = raw.due;
        else errors.push({ pointer: `${pointer}/due`, code: 'isBoolean' });
      }
    }
    if (kind === 'calculation') {
      allowed.add('formula');
      const f = raw.formula;
      if (
        !isObject(f) ||
        !FORMULA_MODES.includes(f.mode as string) ||
        typeof f.left !== 'string' ||
        (f.right !== undefined && typeof f.right !== 'string') ||
        (f.group !== undefined && typeof f.group !== 'string') ||
        Object.keys(f).some(
          (key) => !['mode', 'left', 'right', 'group'].includes(key),
        )
      )
        errors.push({ pointer: `${pointer}/formula`, code: 'formula' });
      else
        def.formula = {
          mode: f.mode as Formula['mode'],
          left: f.left,
          ...(typeof f.right === 'string' ? { right: f.right } : {}),
          ...(typeof f.group === 'string' ? { group: f.group } : {}),
        };
    }
  } else {
    errors.push({ pointer: `${pointer}/kind`, code: 'isIn' });
  }
  for (const key of Object.keys(raw))
    if (!allowed.has(key))
      errors.push({
        pointer: `${pointer}/${key}`,
        code: 'whitelistValidation',
      });
  return result;
}

function unique(
  fields: (FieldDef | GroupDef | undefined)[],
  pointer: string,
  errors: ProblemField[],
) {
  const seen = new Set<string>();
  fields.forEach((item, index) => {
    if (!item) return;
    if (seen.has(item.id))
      errors.push({ pointer: `${pointer}/${index}/id`, code: 'unique' });
    seen.add(item.id);
  });
}

// A field may only depend on a plain field beside it, never on itself.
function conditions(
  fields: (FieldDef | GroupDef | undefined)[],
  pointer: string,
  errors: ProblemField[],
) {
  fields.forEach((item, index) => {
    const source = item?.showWhen?.source;
    if (source === undefined) return;
    const target = fields.find((other) => other?.id === source);
    if (
      !target ||
      target === item ||
      target.kind === 'group' ||
      target.kind === 'calculation'
    )
      errors.push({
        pointer: `${pointer}/${index}/showWhen/source`,
        code: 'source',
      });
  });
}

// The same rules as the tracker's formulaError: numeric sources, a group for
// row totals, and one currency throughout.
function formulas(fields: Definition, errors: ProblemField[]) {
  fields.forEach((item, index) => {
    if (item.kind !== 'calculation' || !item.formula) return;
    const f = item.formula;
    const at = `/fields/${index}/formula`;
    const rows = f.mode === 'sum' || f.mode === 'sumProduct';
    const group = fields.find(
      (other): other is GroupDef =>
        other.kind === 'group' && other.id === f.group,
    );
    if (rows && !group) {
      errors.push({ pointer: `${at}/group`, code: 'source' });
      return;
    }
    // The tracker's editor can leave an unused key behind when the mode
    // changes; keep only what the mode reads.
    if (!rows) delete f.group;
    if (f.mode === 'sum') delete f.right;
    const inputs: FieldDef[] = rows
      ? (group as GroupDef).children
      : (fields.filter((other) => other.kind !== 'group') as FieldDef[]);
    const source = (key?: string) =>
      inputs.find((other) => other.id === key && NUMERIC.includes(other.kind));
    const a = source(f.left);
    const b = source(f.right);
    if (!a) errors.push({ pointer: `${at}/left`, code: 'source' });
    if (f.mode !== 'sum' && !b)
      errors.push({ pointer: `${at}/right`, code: 'source' });
    const currencies = [a, b]
      .filter((x) => x?.kind === 'money')
      .map((x) => x?.unit ?? 'GHS');
    if (
      new Set(currencies).size > 1 ||
      (item.unit && currencies.some((unit) => unit !== item.unit))
    )
      errors.push({ pointer: `${at}`, code: 'currency' });
  });
}

// Validates a template's fields and returns a normalized copy, or throws 422.
export function parseDefinition(raw: unknown): Definition {
  const errors: ProblemField[] = [];
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 100)
    invalid([{ pointer: '/fields', code: 'arraySize' }]);
  const parsed = raw.map((item, index) =>
    field(item, `/fields/${index}`, errors, true),
  );
  unique(parsed, '/fields', errors);
  conditions(parsed, '/fields', errors);
  if (!errors.length) formulas(parsed as Definition, errors);
  if (errors.length) invalid(errors);
  return parsed as Definition;
}

const blank = (value: unknown) => value === undefined || value === '';

// Mirrors contactHref in apps/tracker/lib/fields.ts, so that the server keeps
// out what the tracker would refuse to show as a link.
function contact(kind: 'email' | 'tel' | 'url', value: string) {
  if (kind === 'url') {
    const control = [...value].some(
      (c) => c.charCodeAt(0) < 32 || c === '\x7f',
    );
    if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]/.test(value) || control)
      return false;
    try {
      const url = new URL(value);
      return Boolean(url.hostname) && !url.username && !url.password;
    } catch {
      return false;
    }
  }
  if (kind === 'email') {
    if (value.length > 254) return false;
    const parts = value.split('@');
    if (parts.length !== 2) return false;
    const [user, host] = parts;
    if (
      !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}$/i.test(user) ||
      user.startsWith('.') ||
      user.endsWith('.') ||
      user.includes('..')
    )
      return false;
    return host
      .split('.')
      .every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(part));
  }
  if (value.length > 48) return false;
  const parts = /^([+]?[\d() .-]+?)(?: *(?:ext\.?|x) *(\d{1,8}))?$/i.exec(
    value.trim(),
  );
  return (
    Boolean(parts) && /^\+?\d{3,15}$/.test(parts![1].replace(/[() .-]/g, ''))
  );
}

function accepts(def: FieldDef, value: unknown) {
  if (def.kind === 'checkbox') return typeof value === 'boolean';
  if (typeof value !== 'string') return false;
  switch (def.kind) {
    case 'text':
      return value.length <= 4000;
    case 'textarea':
      return value.length <= 20000;
    case 'number':
    case 'money':
    case 'percent':
      return NUMBER.test(value);
    case 'date':
      return validDate(value);
    case 'time':
      return TIME.test(value);
    case 'choice':
      return (def.options ?? []).includes(value);
    case 'email':
    case 'tel':
    case 'url':
      return contact(def.kind, value);
    case 'link':
    case 'file':
      return REFERENCE.test(value);
    default:
      return false;
  }
}

function scalar(
  def: FieldDef,
  value: unknown,
  pointer: string,
  complete: boolean,
  errors: ProblemField[],
) {
  if (blank(value)) {
    if (complete && def.required) errors.push({ pointer, code: 'required' });
    return;
  }
  if (!accepts(def, value)) errors.push({ pointer, code: def.kind });
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// The tracker's visibleField: a field with a condition shows only when its
// source's submitted value, as text, equals the condition.
export function visible(
  def: { showWhen?: ShowWhen },
  values: Record<string, unknown>,
) {
  const rule = def.showWhen;
  return !rule || String(values[rule.source] ?? 'false') === rule.equals;
}

const amount = (value: unknown) =>
  typeof value === 'string' && NUMBER.test(value) ? Number(value) : undefined;

// The tracker's calculate: empty inputs (including an incomplete row) give no
// result, and results are rounded half away from zero to two places.
export function calculate(f: Formula, values: Values): string {
  function pair(data: Record<string, unknown>) {
    const a = amount(data[f.left]);
    const b = f.right ? amount(data[f.right]) : undefined;
    if (a === undefined) return undefined;
    if (f.mode === 'sum') return a;
    if (b === undefined) return undefined;
    return f.mode === 'percent' ? (a * b) / 100 : a * b;
  }
  let total = 0;
  if (f.mode === 'sum' || f.mode === 'sumProduct') {
    const rows = f.group ? values[f.group] : undefined;
    if (!Array.isArray(rows) || !rows.length) return '';
    for (const row of rows) {
      const result = pair(row.values);
      if (result === undefined) return '';
      total += result;
    }
  } else {
    const result = pair(values);
    if (result === undefined) return '';
    total = result;
  }
  if (
    !Number.isFinite(total) ||
    Math.abs(total) > Number.MAX_SAFE_INTEGER / 100
  )
    return '';
  return (
    (Math.sign(total) * Math.round((Math.abs(total) + Number.EPSILON) * 100)) /
    100
  ).toFixed(2);
}

// Checks values against the pinned definition and returns what is stored:
// hidden fields are dropped, and calculations are worked out here, whatever
// the client sent for them. Drafts may leave required fields empty; a
// complete record may not.
export function checkValues(
  definition: Definition,
  raw: unknown,
  complete: boolean,
): Values {
  if (!isObject(raw)) invalid([{ pointer: '/values', code: 'isObject' }]);
  const errors: ProblemField[] = [];
  const stored: Values = {};
  const byId = new Map(definition.map((item) => [item.id, item]));
  for (const key of Object.keys(raw))
    if (!byId.has(key))
      errors.push({ pointer: `/values/${key}`, code: 'unknownField' });
  for (const def of definition) {
    const value = raw[def.id];
    const pointer = `/values/${def.id}`;
    if (def.kind === 'calculation' || !visible(def, raw)) continue;
    if (def.kind !== 'group') {
      scalar(def, value, pointer, complete, errors);
      if (!blank(value)) stored[def.id] = value as Scalar;
      continue;
    }
    if (value === undefined) {
      if (complete && def.required) errors.push({ pointer, code: 'required' });
      continue;
    }
    if (!Array.isArray(value) || value.length > 100) {
      errors.push({ pointer, code: 'rows' });
      continue;
    }
    if (complete && def.required && !value.length)
      errors.push({ pointer, code: 'required' });
    const rowIds = new Set<string>();
    const children = new Map(def.children.map((child) => [child.id, child]));
    const rows: Row[] = [];
    value.forEach((row: unknown, index) => {
      const at = `${pointer}/${index}`;
      if (
        !isObject(row) ||
        typeof row.rowId !== 'string' ||
        !UUID.test(row.rowId) ||
        !isObject(row.values) ||
        Object.keys(row).some((key) => key !== 'rowId' && key !== 'values')
      ) {
        errors.push({ pointer: at, code: 'row' });
        return;
      }
      if (rowIds.has(row.rowId.toLowerCase()))
        errors.push({ pointer: `${at}/rowId`, code: 'unique' });
      rowIds.add(row.rowId.toLowerCase());
      const values = row.values;
      const kept: Record<string, Scalar> = {};
      for (const key of Object.keys(values))
        if (!children.has(key))
          errors.push({ pointer: `${at}/values/${key}`, code: 'unknownField' });
      for (const child of def.children) {
        if (!visible(child, values)) continue;
        const cell = values[child.id];
        scalar(child, cell, `${at}/values/${child.id}`, complete, errors);
        if (!blank(cell)) kept[child.id] = cell as Scalar;
      }
      rows.push({ rowId: row.rowId, values: kept });
    });
    stored[def.id] = rows;
  }
  if (errors.length) invalid(errors);
  for (const def of definition)
    if (def.kind === 'calculation' && def.formula && visible(def, raw)) {
      const result = calculate(def.formula, stored);
      if (result) stored[def.id] = result;
    }
  return stored;
}

// Checks the fields chosen for record cards: plain top-level fields, each once.
export function parseFeatured(
  definition: Definition,
  featured: string[] | null | undefined,
): string[] | null {
  if (featured === undefined || featured === null) return null;
  const errors: ProblemField[] = [];
  const seen = new Set<string>();
  featured.forEach((id, index) => {
    const def = definition.find((item) => item.id === id);
    if (!def || def.kind === 'group')
      errors.push({ pointer: `/featured/${index}`, code: 'source' });
    else if (seen.has(id))
      errors.push({ pointer: `/featured/${index}`, code: 'unique' });
    seen.add(id);
  });
  if (errors.length) invalid(errors);
  return featured;
}
