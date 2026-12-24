import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Paperclip, Trash2, Upload } from "lucide-react";
import {
  fileError,
  fileProblem,
  type Attachment,
  type AttachmentList,
  type Attachments,
  type FileTarget,
} from "../lib/attachments";
import { ApiError } from "../lib/api";
import { deliver } from "../lib/model";
import { attachments } from "../lib/store";
import { bytes, id, when } from "../lib/types";
import { Icon } from "./Kit";
import "./attachments.css";

export type Shelf = {
  api: Attachments;
  target: FileTarget;
  list?: AttachmentList;
  error: string;
  reload: () => Promise<void>;
};

// An item's files, read once and shared by its details and payment history.
// `version` changes when the item does, since that can change who may add.
// Demo builds have none: they keep sample files in the browser instead.
export function useAttachments(
  target: FileTarget,
  version: number,
  api = attachments(),
): Shelf | undefined {
  const [list, keep] = useState<AttachmentList>();
  const [error, fail] = useState("");
  const latest = useRef(0);
  const { id: item, kind, workspace } = target;
  const reload = useCallback(async () => {
    if (!api) return;
    const turn = ++latest.current;
    try {
      const next = await api.list({ id: item, kind, workspace });
      if (turn !== latest.current) return;
      keep(next);
      fail("");
    } catch (e) {
      if (turn === latest.current) fail(fileError(e));
    }
  }, [api, item, kind, workspace]);
  useEffect(() => {
    void reload();
    return () => {
      latest.current++;
    };
  }, [reload, version]);
  return api && { api, target, list, error, reload };
}

function FileRow({
  file,
  shelf,
  removed,
}: {
  file: Attachment;
  shelf: Shelf;
  removed: () => void;
}) {
  // Where the keyboard goes back to when the question closes.
  const opener = useRef<HTMLButtonElement>(null);
  const [asking, ask] = useState(false);
  const [busy, wait] = useState("");
  const [error, fail] = useState("");
  async function run(label: string, work: () => Promise<void>) {
    wait(label);
    fail("");
    try {
      await work();
    } catch (e) {
      fail(fileError(e));
    } finally {
      wait("");
    }
  }
  const { api, target } = shelf;
  return (
    <li>
      <div className="at-row">
        <Paperclip size={16} aria-hidden />
        <span className="at-name">
          {file.name}
          <small>
            {[bytes(file.bytes), when(Date.parse(file.createdAt)), file.addedBy]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </span>
        {shelf.list?.enabled && (
          <Icon
            label={"Download " + file.name}
            onClick={() => {
              if (!busy)
                void run("Downloading…", async () =>
                  deliver(await api.read(target, file.id), file.name),
                );
            }}
          >
            <Download />
          </Icon>
        )}
        {file.canRemove && (
          <Icon
            label={"Remove " + file.name}
            onClick={(e) => {
              opener.current = e.currentTarget;
              ask(true);
            }}
          >
            <Trash2 />
          </Icon>
        )}
      </div>
      {asking && (
        <div
          className="at-ask"
          role="group"
          aria-label={"Remove " + file.name + "?"}
        >
          <span>Remove this file for everyone?</span>
          <button
            type="button"
            className="btn"
            autoFocus
            disabled={!!busy}
            onClick={() => {
              ask(false);
              opener.current?.focus();
            }}
          >
            Keep
          </button>
          <button
            type="button"
            className="btn danger"
            disabled={!!busy}
            onClick={() =>
              void run("Removing…", async () => {
                await api.remove(target, file.id);
                await shelf.reload();
                removed();
              })
            }
          >
            Remove
          </button>
        </div>
      )}
      <small role="status">{busy}</small>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}

// The files of an item, or with `payment` the receipts of that payment.
// Nothing shows while file storage is off, unless there are files already.
export function FileSection({
  shelf,
  payment,
}: {
  shelf?: Shelf;
  payment?: string;
}) {
  const [sending, send] = useState("");
  const [error, fail] = useState("");
  // A file whose upload failed, with its key: trying again never stores it twice.
  const [failed, keep] = useState<{ file: File; key: string }>();
  const section = useRef<HTMLElement>(null);
  if (!shelf) return null;
  const { api, target, list } = shelf;
  if (!list)
    return shelf.error && !payment ? (
      <section className="at">
        <h3>Files</h3>
        <p className="error" role="alert">
          The files could not be loaded. {shelf.error}
        </p>
        <button
          type="button"
          className="btn"
          onClick={() => void shelf.reload()}
        >
          Try again
        </button>
      </section>
    ) : null;
  const rows = list.entries.filter((file) => file.paymentId === payment);
  const mayAdd = list.enabled && (payment ? list.canAddReceipt : list.canAdd);
  if (!rows.length && !mayAdd) return null;

  async function add(file: File, key = id()) {
    const problem = fileProblem(file, list!.maxBytes);
    keep(undefined);
    fail(problem);
    if (problem) return;
    send(file.name);
    try {
      await api.add(target, file, key, payment);
      await shelf!.reload();
    } catch (e) {
      fail(file.name + " was not added. " + fileError(e));
      // Once an upload has ended, only a new one can store the file.
      const ended = e instanceof ApiError && e.status === 409;
      keep({ file, key: ended ? id() : key });
    } finally {
      send("");
    }
  }
  return (
    <section
      ref={section}
      tabIndex={-1}
      className={payment ? "at at-receipt" : "at"}
      aria-label={payment ? "Receipts" : "Files"}
    >
      {!payment && <h3>Files{rows.length ? " · " + rows.length : ""}</h3>}
      {rows.length > 0 && (
        <ul>
          {rows.map((file) => (
            <FileRow
              key={file.id}
              file={file}
              shelf={shelf}
              removed={() => section.current?.focus()}
            />
          ))}
        </ul>
      )}
      {!list.enabled && !payment && (
        <small>
          File storage is switched off right now, so these files can’t be
          opened.
        </small>
      )}
      {mayAdd && (
        <>
          <label className={"btn file-label" + (sending ? " at-busy" : "")}>
            <Upload size={16} aria-hidden />
            {payment ? "Add receipt" : "Add file"}
            <input
              type="file"
              aria-label={payment ? "Add receipt" : "Add file"}
              disabled={!!sending}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void add(file);
              }}
            />
          </label>
          {!payment && (
            <small>
              Up to {Math.floor(list.maxBytes / 1048576)} MB each. Files are
              kept in DonLoft and are not part of workspace backups.
            </small>
          )}
        </>
      )}
      <small role="status">{sending && "Adding " + sending + "…"}</small>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {failed && (
        <button
          type="button"
          className="btn"
          onClick={() => void add(failed.file, failed.key)}
        >
          Try again
        </button>
      )}
    </section>
  );
}
