'use client'

import { useEffect, useState } from 'react'
import { FileQuestion, Headphones, LoaderCircle } from 'lucide-react'
import { type Version } from '../lib/types'
import './viewer.css'

type Props = { version: Version; name: string }
type Media = 'image' | 'video' | 'audio' | 'pdf'
type Preview =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'text'; body: string; truncated: boolean }
  | { kind: 'table'; rows: string[][]; truncated: boolean }
  | { kind: Media; url: string }

const MAX_TEXT = 256 * 1024
const MAX_ROWS = 200
const MAX_COLUMNS = 36

// Read a bounded preview of delimited text. Keep separators and newlines in quoted cells.
function readTable(body: string, separator: string, truncated: boolean): Preview {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const addCell = () => {
    if (row.length < MAX_COLUMNS) row.push(cell)
    else truncated = true
    cell = ''
  }

  for (let i = 0; i < body.length; i++) {
    const char = body[i]
    if (rows.length === MAX_ROWS) {
      truncated = true
      break
    }
    if (char === '"' && (quoted || !cell)) {
      if (quoted && body[i + 1] === '"') {
        cell += '"'
        i++
      } else quoted = !quoted
    } else if (!quoted && char === separator) {
      addCell()
    } else if (!quoted && (char === '\r' || char === '\n')) {
      addCell()
      rows.push(row)
      row = []
      if (char === '\r' && body[i + 1] === '\n') i++
    } else cell += char
  }
  if (row.length || cell) {
    addCell()
    rows.push(row)
  }
  return { kind: 'table', rows, truncated }
}

const fallbackTypes: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  pdf: 'application/pdf',
  json: 'application/json',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
}

async function getContent(version: Version, signal: AbortSignal) {
  if (version.blob) return version.blob
  if (!version.url) throw new Error('Missing file')
  const url = new URL(version.url, location.href)
  if (url.origin !== location.origin || !/^https?:$/.test(url.protocol))
    throw new Error('Invalid source')
  const response = await fetch(url, { signal, credentials: 'same-origin', redirect: 'error' })
  if (!response.ok) throw new Error('File unavailable')
  return response.blob()
}

function Notice({ message }: { message: string }) {
  return (
    <div className="viewer-notice" role="status">
      <FileQuestion size={34} aria-hidden />
      <strong>Preview unavailable</strong>
      <span>{message}</span>
    </div>
  )
}

function Content({ version, name }: Props) {
  const [preview, setPreview] = useState<Preview>({ kind: 'loading' })
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let objectUrl: string | undefined
    async function load(): Promise<Preview> {
      const data = await getContent(version, signal)
      if (!data.size) return { kind: 'error', message: 'This file is empty.' }
      const extension = name.split('.').pop()?.toLowerCase() ?? ''
      let type = (version.type || data.type).split(';')[0].trim().toLowerCase()
      if (!type || type === 'application/octet-stream')
        type = Object.hasOwn(fallbackTypes, extension) ? fallbackTypes[extension] : ''
      if (
        type === 'text/csv' ||
        type === 'text/tab-separated-values' ||
        type === 'text/plain' ||
        type === 'text/markdown' ||
        type === 'application/json' ||
        (extension === 'csv' && type === 'application/vnd.ms-excel')
      ) {
        const body = await data.slice(0, MAX_TEXT).text()
        const truncated = data.size > MAX_TEXT
        if (
          type === 'text/csv' ||
          type === 'text/tab-separated-values' ||
          extension === 'csv' ||
          extension === 'tsv'
        ) {
          return readTable(
            body,
            type === 'text/tab-separated-values' || extension === 'tsv' ? '\t' : ',',
            truncated,
          )
        }
        return { kind: 'text', body, truncated }
      }
      let kind: Media
      if (/^image\/(png|jpeg|webp|gif|avif|bmp)$/.test(type)) kind = 'image'
      else if (/^video\/(mp4|webm|ogg|quicktime)$/.test(type)) kind = 'video'
      else if (/^audio\/(mpeg|mp4|wav|x-wav|webm|ogg|aac|flac)$/.test(type)) kind = 'audio'
      else if (type === 'application/pdf' && (await data.slice(0, 5).text()) === '%PDF-') kind = 'pdf'
      else return { kind: 'error', message: 'This file format cannot be displayed here.' }
      signal.throwIfAborted()
      objectUrl = URL.createObjectURL(data.slice(0, data.size, type))
      return { kind, url: objectUrl }
    }
    load()
      .then((result) => {
        if (!signal.aborted) setPreview(result)
      })
      .catch(() => {
        if (!signal.aborted)
          setPreview({
            kind: 'error',
            message: 'The file could not be loaded. Check your connection and reopen it.',
          })
      })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [version, name])

  if (failed) return <Notice message="Your browser could not open this media file." />
  if (preview.kind === 'error') return <Notice message={preview.message} />
  if (preview.kind === 'loading')
    return (
      <div className="viewer-notice" role="status">
        <LoaderCircle size={25} aria-hidden />
        Loading preview…
      </div>
    )
  if (preview.kind === 'text' || preview.kind === 'table')
    return (
      <div className="viewer-document" tabIndex={0} role="region" aria-label={name}>
        {preview.truncated && <div className="viewer-limited">Showing part of this file.</div>}
        {preview.kind === 'text' ? (
          <pre>{preview.body}</pre>
        ) : (
          <table aria-label={name}>
            <thead>
              <tr>
                {preview.rows[0]?.map((cell, i) => (
                  <th key={i} scope="col">
                    {cell}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.slice(1).map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    )
  const onError = () => setFailed(true)
  if (preview.kind === 'image') {
    // Local blob URLs are already sized by the browser and do not use a remote optimizer.
    return <img src={preview.url} alt={name} onError={onError} />
  }
  if (preview.kind === 'video')
    return (
      <video
        src={preview.url}
        aria-label={name}
        onError={onError}
        controls
        playsInline
        preload="metadata"
      />
    )
  if (preview.kind === 'audio')
    return (
      <div className="viewer-audio">
        <Headphones size={44} aria-hidden />
        <audio src={preview.url} aria-label={name} onError={onError} controls preload="metadata" />
      </div>
    )
  const sampleCover = !version.blob && version.url?.match(/^\/samples\/(budget|forma|guide)\.pdf$/)
  return (
    <object data={preview.url} type="application/pdf" aria-label={name}>
      {sampleCover ? (
        <img
          src={'/samples/' + sampleCover[1] + '-preview.png'}
          alt={name + ' · first page'}
          onError={onError}
        />
      ) : (
        <Notice message="Your browser cannot display this PDF inline." />
      )}
    </object>
  )
}

export default function Viewer({ version, name }: Props) {
  return (
    <div className="viewer">
      <Content key={version.id} version={version} name={name} />
    </div>
  )
}
