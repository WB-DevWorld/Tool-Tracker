import { Problem, type ProblemField } from './problem.js';

// Form definitions and the values recorded against them. The shapes follow
// the Field, Group, Values and Row schemas in apps/tracker/docs/openapi.json.

export type ScalarKind = 'text' | 'number' | 'date' | 'checkbox' | 'choice';
export type FieldDef = {
  id: string;
  label: string;
  required: boolean;
  kind: ScalarKind;
  options?: string[];
};
export type GroupDef = {
  id: string;
  label: string;
  required: boolean;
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
const SCALAR_KINDS = ['text', 'number', 'date', 'checkbox', 'choice'];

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
  const allowed = new Set(['id', 'label', 'required', 'kind']);
  const { id, required, kind } = raw;
  const label = typeof raw.label === 'string' ? raw.label.trim() : raw.label;
  if (typeof id !== 'string' || !ID.test(id))
    errors.push({ pointer: `${pointer}/id`, code: 'matches' });
  if (typeof label !== 'string' || !label || label.length > 160)
    errors.push({ pointer: `${pointer}/label`, code: 'length' });
  if (typeof required !== 'boolean')
    errors.push({ pointer: `${pointer}/required`, code: 'isBoolean' });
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
      result = {
        id: id as string,
        label: label as string,
        required: required as boolean,
        kind: 'group',
        children: parsed as FieldDef[],
      };
    }
  } else if (typeof kind === 'string' && SCALAR_KINDS.includes(kind)) {
    result = {
      id: id as string,
      label: label as string,
      required: required as boolean,
      kind: kind as ScalarKind,
    };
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
        result.options = trimmed;
      }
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

// Validates a template's fields and returns a normalized copy, or throws 422.
export function parseDefinition(raw: unknown): Definition {
  const errors: ProblemField[] = [];
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 100)
    invalid([{ pointer: '/fields', code: 'arraySize' }]);
  const parsed = raw.map((item, index) =>
    field(item, `/fields/${index}`, errors, true),
  );
  unique(parsed, '/fields', errors);
  if (errors.length) invalid(errors);
  return parsed as Definition;
}

const blank = (value: unknown) => value === undefined || value === '';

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
  const ok =
    def.kind === 'checkbox'
      ? typeof value === 'boolean'
      : typeof value === 'string' &&
        value.length <= 4000 &&
        (def.kind === 'text' ||
          (def.kind === 'number' && NUMBER.test(value)) ||
          (def.kind === 'date' && validDate(value)) ||
          (def.kind === 'choice' && (def.options ?? []).includes(value)));
  if (!ok) errors.push({ pointer, code: def.kind });
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// Checks values against the pinned definition. Drafts may leave required
// fields empty; a complete record may not.
export function checkValues(
  definition: Definition,
  raw: unknown,
  complete: boolean,
): Values {
  if (!isObject(raw)) invalid([{ pointer: '/values', code: 'isObject' }]);
  const errors: ProblemField[] = [];
  const byId = new Map(definition.map((item) => [item.id, item]));
  for (const key of Object.keys(raw))
    if (!byId.has(key))
      errors.push({ pointer: `/values/${key}`, code: 'unknownField' });
  for (const def of definition) {
    const value = raw[def.id];
    const pointer = `/values/${def.id}`;
    if (def.kind !== 'group') {
      scalar(def, value, pointer, complete, errors);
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
      for (const key of Object.keys(values))
        if (!children.has(key))
          errors.push({ pointer: `${at}/values/${key}`, code: 'unknownField' });
      for (const child of def.children)
        scalar(
          child,
          values[child.id],
          `${at}/values/${child.id}`,
          complete,
          errors,
        );
    });
  }
  if (errors.length) invalid(errors);
  return raw as Values;
}
