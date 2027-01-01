import type { Workspace } from './types.ts'
import { currencies, type Field, type Template } from './tracker.ts'

// The forms every workspace starts with.
export function starterTemplates(workspace: Workspace): Template[] {
  const cards: Record<string, string[]> = {
    service: ['asset', 'next', 'total'],
    expense: ['vendor', 'due', 'amount', 'calculated'],
    log: ['date', 'subject'],
    domain: ['domain', 'expiry', 'registrar'],
    licence: ['holder', 'expiry'],
    asset: ['asset', 'location', 'next'],
    recurring: ['basis', 'due', 'amount', 'calculated'],
  }
  function create(key: string, name: string, fields: Field[]): Template {
    return { id: workspace + '-' + key, name, workspace, fields, version: 1, featured: cards[key] }
  }
  function expenseFields(): Field[] {
    return [
      { id: 'date', label: 'Expense date', kind: 'date', required: true },
      { id: 'vendor', label: 'Vendor', kind: 'text' },
      {
        id: 'currency',
        label: 'Currency',
        kind: 'choice',
        options: [...currencies],
        required: true,
      },
      {
        id: 'basis',
        label: 'Amount type',
        kind: 'choice',
        options: ['Exact', 'Estimate', 'Variable', 'Range', 'Unknown', 'Percentage'],
        required: true,
      },
      { id: 'amount', label: 'Amount', kind: 'number' },
      { id: 'upper', label: 'Upper amount', kind: 'number' },
      {
        id: 'base',
        label: 'Base amount',
        kind: 'number',
        required: true,
        showWhen: { source: 'basis', equals: 'Percentage' },
      },
      {
        id: 'rate',
        label: 'Percentage',
        kind: 'percent',
        required: true,
        showWhen: { source: 'basis', equals: 'Percentage' },
      },
      {
        id: 'calculated',
        label: 'Calculated amount',
        kind: 'calculation',
        formula: { mode: 'percent', left: 'base', right: 'rate' },
        showWhen: { source: 'basis', equals: 'Percentage' },
      },
      { id: 'due', label: 'Due date', kind: 'date', due: true },
    ]
  }
  return [
    create('service', 'Equipment service', [
      { id: 'asset', label: 'Equipment ID', kind: 'text', required: true },
      { id: 'date', label: 'Service date', kind: 'date', required: true },
      { id: 'equipment', label: 'Linked equipment', kind: 'link' },
      { id: 'technician', label: 'Technician', kind: 'text' },
      { id: 'next', label: 'Next service', kind: 'date', due: true },
      {
        id: 'parts',
        label: 'Parts used',
        kind: 'group',
        children: [
          { id: 'part', label: 'Part', kind: 'text', required: true },
          { id: 'qty', label: 'Quantity', kind: 'number', required: true },
          { id: 'cost', label: 'Unit cost (GHS)', kind: 'number' },
        ],
      },
      {
        id: 'total',
        label: 'Parts total',
        kind: 'calculation',
        unit: 'GHS',
        formula: { mode: 'sumProduct', group: 'parts', left: 'qty', right: 'cost' },
      },
      { id: 'tested', label: 'Equipment tested', kind: 'checkbox' },
    ]),
    create('expense', 'Expense', expenseFields()),
    create('log', 'General log', [
      { id: 'date', label: 'Date', kind: 'date', required: true },
      { id: 'subject', label: 'Subject', kind: 'text' },
      { id: 'notes', label: 'Notes', kind: 'textarea', required: true },
      { id: 'followUp', label: 'Follow-up needed', kind: 'checkbox' },
      {
        id: 'due',
        label: 'Follow-up due',
        kind: 'date',
        due: true,
        showWhen: { source: 'followUp', equals: 'true' },
      },
    ]),
    create('domain', 'Domain renewal', [
      { id: 'domain', label: 'Domain name', kind: 'text', required: true },
      { id: 'registrar', label: 'Registrar', kind: 'text' },
      { id: 'expiry', label: 'Expiry date', kind: 'date', required: true, due: true },
      { id: 'cost', label: 'Renewal fee', kind: 'money', unit: 'GHS' },
      { id: 'auto', label: 'Automatic renewal', kind: 'checkbox' },
      { id: 'plan', label: 'Related subscription', kind: 'link' },
    ]),
    create('licence', 'Licence or certificate', [
      { id: 'holder', label: 'Issued to', kind: 'text', required: true },
      { id: 'issuer', label: 'Issued by', kind: 'text' },
      { id: 'issued', label: 'Date issued', kind: 'date' },
      { id: 'expiry', label: 'Expiry date', kind: 'date', due: true, required: true },
      { id: 'document', label: 'Supporting document', kind: 'file' },
      { id: 'item', label: 'Related tool or asset', kind: 'link' },
    ]),
    create('asset', 'Generator or asset', [
      { id: 'asset', label: 'Equipment ID', kind: 'text', required: true },
      { id: 'location', label: 'Location', kind: 'text' },
      { id: 'serial', label: 'Serial number', kind: 'text' },
      { id: 'purchase', label: 'Purchase price', kind: 'money', unit: 'GHS' },
      { id: 'date', label: 'Purchased on', kind: 'date' },
      { id: 'next', label: 'Next service', kind: 'date', due: true },
      { id: 'manual', label: 'Manual or warranty', kind: 'file' },
    ]),
    create('recurring', 'Recurring expense', [
      ...expenseFields(),
      { id: 'agreement', label: 'Related agreement', kind: 'link' },
    ]),
  ]
}
