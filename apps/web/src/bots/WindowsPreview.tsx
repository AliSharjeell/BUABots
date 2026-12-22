import { useState, useRef, useEffect } from "react";
import { T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  RotateCwIcon,
  FolderOpenIcon,
  PlusIcon,
  XIcon,
} from "lucide-react";
import { apiJson } from "./types";

type Frame = {
  frame: string;
  width: number;
  height: number;
  pointer?: { x: number; y: number } | null;
  tabId: number;
  url: string;
  tabs: { id: number; title: string; url: string }[];
};
type LocalFile = { name: string; size: number; modified: number };
const button = "rounded p-1 hover:bg-muted disabled:opacity-40";
export function WindowsPreview({ id, control }: { id: string; control: boolean }) {
  const gt = useGT();
  const [frame, setFrame] = useState<Frame>();
  const [error, setError] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [folder, setFolder] = useState("");
  const [files, setFiles] = useState<LocalFile[]>([]);
  const queue = useRef(Promise.resolve());
  const lastInput = useRef(0);
  const path = "/bots/" + encodeURIComponent(id) + "/desktop/";
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribe to the active bot's window only while the client is visible
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    let previous = "";
    let unchanged = 0;
    async function refresh() {
      if (!document.hidden) {
        try {
          const result = await apiJson<{ value: Frame }>(path + "preview", {
            method: "POST",
            body: "{}",
            signal: controller.signal,
          });
          if (!controller.signal.aborted) {
            setPreviewError("");
            unchanged = previous === result.value.frame ? unchanged + 1 : 0;
            previous = result.value.frame;
            setFrame(result.value);
          }
        } catch (e) {
          if (!controller.signal.aborted) setPreviewError(String(e));
        }
      }
      if (!controller.signal.aborted)
        timer = window.setTimeout(
          refresh,
          control && Date.now() - lastInput.current < 3000
            ? 160
            : unchanged > 5 && !control
              ? 2000
              : 850,
        );
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, control]);
  function input(op: string, args: Record<string, unknown> = {}) {
    if (!control) return;
    lastInput.current = Date.now();
    setError("");
    queue.current = queue.current
      .then(async () => {
        const response = await apiJson<{ value: LocalFile[] }>(path + "input", {
          method: "POST",
          body: JSON.stringify({ op, tabId: frame?.tabId, ...args }),
        });
        if (op === "files") setFiles(response.value);
      })
      .catch((e) => {
        setError(String(e));
      });
  }
  function browse(dir: string) {
    setFiles([]);
    setFolder(dir);
    if (dir) input("files", { folder: dir });
  }
  function point(event: React.MouseEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height };
  }
  return (
    <div className="flex size-full min-h-0 flex-col">
      {control && (
        <div className="flex flex-wrap items-center gap-1 border-b border-border bg-background px-2 py-1 text-xs">
          <button className={button} aria-label={gt`Back`} onClick={() => input("back")}>
            <ArrowLeftIcon size={14} />
          </button>
          <button className={button} aria-label={gt`Forward`} onClick={() => input("forward")}>
            <ArrowRightIcon size={14} />
          </button>
          <button className={button} aria-label={gt`Reload`} onClick={() => input("reload")}>
            <RotateCwIcon size={14} />
          </button>
          <form
            className="min-w-24 flex-1"
            onSubmit={(event) => {
              event.preventDefault();
              const value = String(new FormData(event.currentTarget).get("url")).trim();
              if (value)
                input("navigate", { url: value.includes("://") ? value : "https://" + value });
            }}
          >
            <input
              key={frame?.url}
              name="url"
              aria-label={gt`Browser address`}
              className="w-full rounded border border-border bg-muted px-2 py-1"
              defaultValue={frame?.url === "about:blank" ? "" : frame?.url}
              placeholder={gt`Enter a web address`}
              onFocus={(e) => e.target.select()}
            />
          </form>
          {frame && frame.tabs.length > 1 && (
            <>
              <select
                aria-label={gt`Browser tabs`}
                className="max-w-28 bg-background"
                value={frame.tabId}
                onChange={(e) => input("switch", { id: Number(e.target.value) })}
              >
                {frame.tabs.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title || t.url}
                  </option>
                ))}
              </select>
              <button className={button} aria-label={gt`Close tab`} onClick={() => input("close")}>
                <XIcon size={14} />
              </button>
            </>
          )}
          <button className={button} aria-label={gt`New tab`} onClick={() => input("open")}>
            <PlusIcon size={14} />
          </button>
          <button
            className="flex items-center gap-1 rounded px-2 py-1 hover:bg-muted"
            onClick={() => browse(folder ? "" : "downloads")}
          >
            <FolderOpenIcon size={14} />
            <T>Files</T>
          </button>
        </div>
      )}
      {previewError && (
        <div className="bg-background p-1 text-center text-xs text-muted-foreground">
          {previewError}
        </div>
      )}
      {error && (
        <button className="bg-background p-2 text-xs text-destructive" onClick={() => setError("")}>
          {error}
        </button>
      )}
      {control && folder && (
        <div className="max-h-[40%] overflow-auto bg-background px-3 py-2 text-xs">
          <div className="flex items-center gap-3">
            {["downloads", "desktop", "workspace"].map((dir, i) => (
              <button
                key={dir}
                className={folder === dir ? "font-semibold" : "text-muted-foreground"}
                onClick={() => browse(dir)}
              >
                {[gt`Downloads`, gt`Desktop`, gt`Workspace`][i]}
              </button>
            ))}
          </div>
          <p className="my-2 text-muted-foreground">
            <T>Recent files, newest first. Attaching a file may upload it immediately.</T>
          </p>
          {files.map((f) => (
            <div key={f.name} className="flex items-center gap-2 border-t border-border py-1">
              <span className="flex-1 truncate">{f.name}</span>
              <span>{new Date(f.modified).toLocaleString()}</span>
              <button
                className={button}
                disabled={!frame?.url.startsWith("http")}
                onClick={() => {
                  if (frame)
                    input("upload", { folder, name: f.name, origin: new URL(frame.url).origin });
                }}
              >
                <T>Attach</T>
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="flex min-h-0 flex-1 items-center justify-center [container-type:size]">
        {frame?.url === "about:blank" ? (
          <span className="text-muted-foreground text-xs">
            {control
              ? gt`Enter a web address above to start.`
              : gt`Ask your bot to open a site or choose Take Control to browse.`}
          </span>
        ) : frame ? (
          <button
            type="button"
            disabled={!control}
            aria-label={gt`Bot browser page`}
            className="relative block overflow-hidden"
            style={{
              width: `min(100cqw, calc(100cqh * ${frame.width}/${frame.height}))`,
              aspectRatio: frame.width / frame.height,
            }}
            onClick={(e) => {
              e.currentTarget.focus();
              if (e.detail) input("click", point(e));
            }}
            onWheel={(e) => {
              if (control)
                input("scroll", {
                  ...point(e),
                  delta: -Math.sign(e.deltaY) * Math.max(1, Math.round(Math.abs(e.deltaY) / 100)),
                });
            }}
            onPaste={(e) => {
              e.preventDefault();
              input("type", { text: e.clipboardData.getData("text") });
            }}
            onKeyDown={(e) => {
              if (e.ctrlKey || e.metaKey) {
                if (e.key === "a") {
                  e.preventDefault();
                  input("key", { key: "Control+a" });
                }
                return;
              }
              if (e.altKey) return;
              if (e.key.length === 1) {
                e.preventDefault();
                input("type", { text: e.key });
              } else if (
                /^(Enter|Tab|Escape|Backspace|Delete|Home|End|PageDown|PageUp|Arrow(Up|Down|Left|Right))$/.test(
                  e.key,
                )
              ) {
                e.preventDefault();
                input("key", { key: e.key });
              }
            }}
          >
            <img alt="" draggable={false} className="size-full object-contain" src={frame.frame} />
            {frame.pointer && !control && (
              <svg
                aria-hidden="true"
                className="pointer-events-none absolute size-5 drop-shadow-md motion-safe:transition-[left,top] motion-safe:duration-150"
                style={{ left: frame.pointer.x * 100 + "%", top: frame.pointer.y * 100 + "%" }}
                viewBox="0 0 20 20"
              >
                <path
                  d="M1 1L5 17L9 11L16 10Z"
                  fill="var(--color-info)"
                  stroke="var(--color-background)"
                />
              </svg>
            )}
          </button>
        ) : (
          <span className="text-xs text-muted-foreground">
            <T>Opening bot browser…</T>
          </span>
        )}
      </div>
    </div>
  );
}
