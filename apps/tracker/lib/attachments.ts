import { ApiError } from './api.ts'
import type { Entry } from './tracker.ts'
import type { Workspace } from './types.ts'

// Files kept with an item or with one of its payments. The server checks who
// may see, add and remove them, and says so with each list. The files
// themselves are kept in DonLoft.
export type FileTarget = { id: string; kind: Entry['kind']; workspace: Workspace }
export type Attachment = {
  id: string
  name: string
  bytes: number
  createdAt: string
  addedBy?: string
  // The payment this is the receipt for.
  paymentId?: string
  canRemove: boolean
}
export type AttachmentList = {
  // False until file storage is set up on the server.
  enabled: boolean
  maxBytes: number
  canAdd: boolean
  canAddReceipt: boolean
  entries: Attachment[]
}
export type Attachments = {
  list(target: FileTarget): Promise<AttachmentList>
  // Sending the same key again never stores the file twice.
  add(target: FileTarget, file: File, key: string, paymentId?: string): Promise<void>
  read(target: FileTarget, id: string): Promise<Blob>
  remove(target: FileTarget, id: string): Promise<void>
}

const messages: Record<string, string> = {
  ATTACHMENTS_OFF: 'File storage is switched off right now.',
  ATTACHMENTS_SETUP:
    'File storage is not working right now. Ask whoever runs Tool Tracker to check its DonLoft connection.',
  ATTACHMENTS_BUSY: 'File storage is not answering. Try again in a minute.',
  STORAGE_FULL: 'There is no room left for this file. Remove files you no longer need, or choose a smaller one.',
  TOO_MANY_FILES: 'This item already has 20 files, the most it can have. Remove one first.',
  RECORD_LOCKED: 'This record is waiting for approval or approved, so its files can’t change.',
  ASSIGNED_ELSEWHERE: 'This item is assigned to someone else.',
  ADDED_BY_ANOTHER: 'Only a supervisor can remove a file someone else added.',
  FILE_CHECKING: 'This file is still being checked for viruses. Try again in a minute.',
  FILE_BLOCKED: 'This file did not pass the virus check, so it can’t be opened.',
  FILE_REFUSED:
    'File storage refused it as unsafe: it is a program under another name, or opens into far too much data.',
  UPLOAD_ENDED: 'This upload ended early. Add the file again.',
  IN_TRASH: 'Restore this item from Trash first.',
}
export function fileError(error: unknown) {
  if (error instanceof ApiError)
    return (
      messages[error.code ?? ''] ??
      (error.status === 404 ? 'This file or item is no longer available.' : error.message)
    )
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

// Why a file can't be added, before anything is sent.
export function fileProblem(file: Pick<File, 'name' | 'size'>, maxBytes: number) {
  if (!file.size) return file.name + ' is empty. Choose another file.'
  if (file.size > maxBytes)
    return file.name + ' is too large. Choose a file up to ' + Math.floor(maxBytes / 1048576) + ' MB.'
  return ''
}
