'use client'

import { useState } from 'react'
import { useUnsavedGuard } from './useUnsavedGuard'
import {
  Archive,
  ArchiveRestore,
  BadgeCheck,
  ClipboardList,
  Copy,
  CreditCard,
  Factory,
  FormInput,
  Globe,
  Pencil,
  Plus,
  Receipt,
  Search,
  Wrench,
} from 'lucide-react'
import { id, type Workspace } from '../lib/types'
import type { Catalog, Template, Values } from '../lib/tracker'
import { TemplateDesigner, RecordFields, clean, validateRecord } from './RecordFields'
import { Icon, Modal } from './Kit'
import './recordFields.css'

type Props = {
  catalog: Catalog
  workspace?: Workspace
  readOnly?: boolean
  allowPublish?: boolean
  save: (template: Template) => Promise<unknown>
  useTemplate: (t: Template) => void
}

function templateIcon(t: Template) {
  const key = t.id.replace(t.workspace + '-', '')
  const [Icon, color] = (
    {
      asset: [Factory, '#187865'],
      service: [Wrench, '#3159db'],
      expense: [Receipt, '#9e5816'],
      recurring: [CreditCard, '#187865'],
      domain: [Globe, '#246bb4'],
      licence: [BadgeCheck, '#7341b8'],
      log: [ClipboardList, '#6950ba'],
    } as Record<string, [typeof Factory, string]>
  )[key] || [FormInput, '#345df5']
  return (
    <span className="rf-emblem" style={{ color, backgroundColor: color + '12' }}>
      <Icon size={21} />
    </span>
  )
}

export function Templates({
  catalog,
  workspace = catalog.templates[0]?.workspace ?? catalog.entries[0]?.workspace ?? 'team',
  readOnly,
  allowPublish = true,
  save,
  useTemplate,
}: Props) {
  const manage = !readOnly && allowPublish
  const [draft, edit] = useState<Template>()
  const [testing, sample] = useState<Values>()
  const [query, search] = useState('')
  const [archived, toggle] = useState(false)
  const [busy, waiting] = useState(false)
  const [error, warn] = useState('')
  const [dirty, changed] = useState(false)
  const [discard, ask] = useState(false)
  const [retire, request] = useState<Template>()
  const templates = catalog.templates.filter((t) => t.workspace === workspace && !t.localOnly)
  const list = templates.filter(
    (t) =>
      !!t.archived === archived &&
      [t.name, ...t.fields.map((f) => f.label)]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  const existing = templates.find((t) => t.id === draft?.id)
  useUnsavedGuard(dirty && !busy)
  function close() {
    if (busy) return
    if (dirty) return ask(true)
    finish()
  }
  function finish() {
    sample(undefined)
    ask(false)
    changed(false)
    edit(undefined)
    request(undefined)
    warn('')
  }
  function update(t: Template) {
    edit(t)
    changed(true)
    warn('')
  }
  async function persist(t: Template) {
    if (!manage || busy) return
    const ready = { ...t, name: t.name.trim(), fields: clean(t.fields) }
    if (draft && existing && (existing.version + 1 !== draft.version || existing.archived))
      return warn('The saved template has changed. Reopen it before saving.')
    if (
      retire &&
      !templates.some(
        (x) => x.id === retire.id && x.version === retire.version && !!x.archived === !!retire.archived,
      )
    )
      return warn('The template has changed. Reopen it to continue.')
    if (!ready.archived) {
      const issue = validateRecord(ready, {}, false)
      if (issue) return warn(issue)
      if (
        templates.some(
          (x) =>
            !x.archived && x.id !== t.id && x.name.trim().toLowerCase() === ready.name.toLowerCase(),
        )
      )
        return warn('That name is in use. Choose another name.')
    }
    waiting(true)
    try {
      await save(ready)
      search('')
      toggle(false)
      finish()
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Could not save this template. Try again.')
    } finally {
      waiting(false)
    }
  }
  function copy(t: Template) {
    // Field and formula IDs are local to a template. Preserve them when duplicating.
    edit({
      ...structuredClone(t),
      name: t.name.slice(0, 73) + ' copy',
      id: id(),
      version: 1,
      archived: false,
    })
  }
  return (
    <section className="rf-library">
      <div className="rf-topbar">
        <label className="rf-search">
          <Search size={18} />
          <input
            type="search"
            value={query}
            aria-label="Find a template"
            placeholder="Find a template or field"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button className="btn" aria-pressed={archived} onClick={() => toggle(!archived)}>
          {archived ? <ArchiveRestore /> : <Archive />}
          {archived
            ? 'Active templates'
            : 'Archived (' + templates.filter((t) => t.archived).length + ')'}
        </button>
        {manage && (
          <button
            className="btn primary"
            onClick={() =>
              edit({
                workspace,
                id: id(),
                version: 1,
                name: '',
                fields: [{ id: id(), kind: 'text', label: '' }],
              })
            }
          >
            <Plus />
            New template
          </button>
        )}
      </div>
      <div className="rf-cards">
        {list.map((t) => {
          const count = catalog.entries.filter(
            (x) =>
              x.kind === 'record' && !x.deleted && x.workspace === workspace && x.template.id === t.id,
          ).length
          return (
            <article className="rf-tile" key={t.id}>
              <div className="row">
                {templateIcon(t)}
                <small>
                  v{t.version} · {t.fields.length} {t.fields.length === 1 ? 'field' : 'fields'}
                </small>
                {manage && (
                  <div className="row push">
                    <Icon label={'Duplicate ' + t.name} onClick={() => copy(t)}>
                      <Copy />
                    </Icon>
                    <Icon
                      label={(archived ? 'Restore ' : 'Archive ') + t.name}
                      onClick={() => request(t)}
                    >
                      {archived ? <ArchiveRestore /> : <Archive />}
                    </Icon>
                  </div>
                )}
              </div>
              <h2>{t.name}</h2>
              <small>
                {t.fields
                  .slice(0, 4)
                  .map((f) => f.label)
                  .join(' · ')}
                {t.fields.length > 4 ? ' · +' + (t.fields.length - 4) + ' more' : ''}
              </small>
              <footer>
                <small>
                  {count} {count === 1 ? 'record' : 'records'}
                </small>
                {!readOnly && !archived && (
                  <>
                    {manage && (
                      <Icon
                        className="push"
                        label={'Edit ' + t.name}
                        onClick={() => edit({ ...structuredClone(t), version: t.version + 1 })}
                      >
                        <Pencil />
                      </Icon>
                    )}
                    <button
                      className={manage ? 'btn' : 'btn push'}
                      aria-label={'Use template · ' + t.name}
                      onClick={() => useTemplate(t)}
                    >
                      Use template
                    </button>
                  </>
                )}
              </footer>
            </article>
          )
        })}
      </div>
      {!list.length && (
        <div className="empty">
          <FormInput className="accent" />
          <h2>{query ? 'No matching templates' : archived ? 'Nothing archived' : 'No templates yet'}</h2>
          {query ? (
            <button className="text-btn" onClick={() => search('')}>
              Clear search
            </button>
          ) : archived ? (
            <p>Archived templates stay here until you restore them.</p>
          ) : (
            <p>Templates keep the same fields for each new entry.</p>
          )}
        </div>
      )}
      {manage && retire && (
        <Modal title={(retire.archived ? 'Restore' : 'Archive') + ' template'} close={close}>
          <h3>{retire.name}</h3>
          <p>
            {retire.archived
              ? 'Make this template available for new records.'
              : 'Hide this template for new entries. Existing records and their saved layouts will remain available.'}
          </p>
          {error && (
            <div role="alert" className="error">
              {error}
            </div>
          )}
          <footer>
            <button className="btn" onClick={close}>
              Cancel
            </button>
            <button
              className="btn primary"
              disabled={busy}
              onClick={() => persist({ ...retire, archived: !retire.archived })}
            >
              {retire.archived ? 'Restore' : 'Archive'}
            </button>
          </footer>
        </Modal>
      )}
      {manage && draft && (
        <Modal
          styleName="rf-template-modal"
          title={existing ? 'Edit template' : 'New template'}
          close={close}
        >
          {testing ? (
            <>
              <h3>{draft.name}</h3>
              <p>
                Try the form here. Test entries disappear when you return to the builder or save the
                template.
              </p>
              <RecordFields
                previewOnly
                template={{ ...draft, fields: clean(draft.fields) }}
                templates={[]}
                values={testing}
                workspace={workspace}
                entries={catalog.entries}
                onChange={(_, v) => sample(v)}
              />
            </>
          ) : (
            <div className="rf">
              <label className="label">
                Template name
                <input
                  className="input"
                  autoFocus
                  value={draft.name}
                  onChange={(e) => update({ ...draft, name: e.target.value })}
                  placeholder="e.g. Supplier delivery"
                  maxLength={80}
                />
              </label>
              <small>
                {existing
                  ? 'New entries will use version ' +
                    draft.version +
                    '. Previous records keep their saved layout.'
                  : 'Choose reusable fields for this workspace.'}
              </small>
              <TemplateDesigner template={draft} update={update} />
            </div>
          )}
          <footer>
            {discard ? (
              <>
                <strong role="alert">Discard unsaved changes?</strong>
                <button className="btn" onClick={() => ask(false)}>
                  Keep editing
                </button>
                <button className="btn danger" onClick={finish}>
                  Discard
                </button>
              </>
            ) : (
              <>
                {error && (
                  <div role="alert" className="error">
                    {error}
                  </div>
                )}
                <button
                  className="text-btn"
                  disabled={busy}
                  onClick={(e) => {
                    const issue = validateRecord({ ...draft, fields: clean(draft.fields) }, {}, false)
                    if (issue) return warn(issue)
                    warn('')
                    sample(testing ? undefined : {})
                    e.currentTarget.closest('dialog')?.scrollTo(0, 0)
                  }}
                >
                  {testing ? 'Back to builder' : 'Preview form'}
                </button>
                <button className="btn" disabled={busy} onClick={close}>
                  Cancel
                </button>
                <button className="btn primary" disabled={busy} onClick={() => persist(draft)}>
                  {busy ? 'Saving…' : 'Save template'}
                </button>
              </>
            )}
          </footer>
        </Modal>
      )}
    </section>
  )
}
export default Templates
