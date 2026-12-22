import { useState, useRef, useEffect } from "react";
import { T, useGT } from "gt-react";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  FolderOpenIcon,
  GlobeIcon,
  PlusIcon,
  RotateCwIcon,
  SearchIcon,
  XIcon,
} from "lucide-react";

import { cn } from "../lib/utils";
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

const navBtn =
  "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40";

function resolveOmniboxUrl(rawInput: string): string {
  const value = rawInput.trim();
  if (!value) return "https://www.google.com/";
  if (/^https?:\/\//i.test(value)) return value;
  const looksLikeDomain =
    !/\s/.test(value) &&
    (/^localhost(?::\d+)?(\/.*)?$/i.test(value) ||
      /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(\/.*)?$/.test(value) ||
      /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(\/.*)?$/i.test(value));
  if (looksLikeDomain) return `https://${value}`;
  return `https://www.google.com/search?q=${encodeURIComponent(value)}`;
}

function formatTabLabel(
  tab: { readonly title: string; readonly url: string },
  fallbackLabel: string,
): string {
  if (tab.title && tab.title !== "about:blank") return tab.title;
  if (!tab.url || tab.url === "about:blank") return fallbackLabel;
  try {
    return new URL(tab.url).hostname.replace(/^www\./, "") || tab.url;
  } catch {
    return tab.url;
  }
}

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

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribe to the active bot's browser stream while the view is visible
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
      if (!controller.signal.aborted) {
        const recentlyInteracted = Date.now() - lastInput.current < 3500;
        timer = window.setTimeout(
          refresh,
          recentlyInteracted ? 170 : unchanged > 5 && !control ? 1600 : 700,
        );
      }
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [path, control]);

  function input(op: string, args: Record<string, unknown> = {}) {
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

  const tabs = frame?.tabs ?? [];

  return (
    <div className="flex size-full min-h-0 flex-col bg-background">
      {/* Chrome-style Tab Strip */}
      <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-border/70 bg-muted/35 px-1.5 pt-1.5 pb-1">
        {tabs.map((tab) => {
          const isActive = tab.id === frame?.tabId;
          return (
            <div
              key={tab.id}
              className={cn(
                "group flex max-w-44 min-w-20 shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-2xs transition-colors",
                isActive
                  ? "bg-background font-medium text-foreground shadow-xs ring-1 ring-border/70"
                  : "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
              )}
            >
              <button
                type="button"
                onClick={() => input("switch", { id: tab.id })}
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
              >
                <GlobeIcon className="size-3 shrink-0 opacity-70" />
                <span className="truncate">{formatTabLabel(tab, gt`New Tab`)}</span>
              </button>
              <button
                type="button"
                aria-label={gt`Close tab`}
                onClick={(event) => {
                  event.stopPropagation();
                  input("close", { id: tab.id });
                }}
                className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-70 hover:bg-muted hover:text-foreground hover:opacity-100"
              >
                <XIcon className="size-2.5" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          className={navBtn}
          aria-label={gt`New tab`}
          onClick={() => input("open", { url: "https://www.google.com/" })}
        >
          <PlusIcon className="size-3.5" />
        </button>
      </div>

      {/* Navigation & Google Omnibox Bar */}
      <div className="flex shrink-0 items-center gap-1 border-b border-border bg-background px-2 py-1 text-xs">
        <button
          type="button"
          className={navBtn}
          aria-label={gt`Back`}
          onClick={() => input("back")}
        >
          <ArrowLeftIcon className="size-3.5" />
        </button>
        <button
          type="button"
          className={navBtn}
          aria-label={gt`Forward`}
          onClick={() => input("forward")}
        >
          <ArrowRightIcon className="size-3.5" />
        </button>
        <button
          type="button"
          className={navBtn}
          aria-label={gt`Reload`}
          onClick={() => input("reload")}
        >
          <RotateCwIcon className="size-3.5" />
        </button>

        <form
          className="flex min-w-24 flex-1 items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-1 focus-within:border-primary/60"
          onSubmit={(event) => {
            event.preventDefault();
            const raw = String(new FormData(event.currentTarget).get("url") ?? "").trim();
            if (raw) {
              input("navigate", { url: resolveOmniboxUrl(raw) });
            }
          }}
        >
          <SearchIcon className="size-3 shrink-0 text-muted-foreground" />
          <input
            key={frame?.url}
            name="url"
            aria-label={gt`Search Google or enter a web address`}
            className="w-full bg-transparent text-2xs text-foreground outline-none placeholder:text-muted-foreground"
            defaultValue={frame?.url === "about:blank" ? "" : frame?.url}
            placeholder={gt`Search Google or type a URL`}
            onFocus={(e) => e.target.select()}
          />
        </form>

        <button
          type="button"
          className="flex shrink-0 cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-2xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={() => browse(folder ? "" : "downloads")}
        >
          <FolderOpenIcon className="size-3.5" />
          <T>Files</T>
        </button>
      </div>

      {previewError && (
        <div className="bg-background p-1 text-center text-xs text-muted-foreground">
          {previewError}
        </div>
      )}
      {error && (
        <button
          type="button"
          className="bg-background p-1.5 text-xs text-destructive"
          onClick={() => setError("")}
        >
          {error}
        </button>
      )}
      {folder && (
        <div className="max-h-[38%] shrink-0 overflow-auto border-b border-border bg-background px-3 py-2 text-xs">
          <div className="flex items-center gap-3">
            {["downloads", "desktop", "workspace"].map((dir, i) => (
              <button
                type="button"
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
                type="button"
                className="rounded px-2 py-0.5 text-2xs hover:bg-muted disabled:opacity-40"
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

      {/* Always-interactive Live Browser Viewport */}
      <div className="flex min-h-0 flex-1 items-center justify-center bg-black/95 [container-type:size]">
        {frame ? (
          <button
            type="button"
            aria-label={gt`Bot browser page`}
            className="relative block cursor-default overflow-hidden outline-none"
            style={{
              width: `min(100cqw, calc(100cqh * ${frame.width}/${frame.height}))`,
              aspectRatio: frame.width / frame.height,
            }}
            onClick={(e) => {
              e.currentTarget.focus();
              if (e.detail) input("click", point(e));
            }}
            onWheel={(e) => {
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
            {frame.pointer && (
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
            <T>Opening browser…</T>
          </span>
        )}
      </div>
    </div>
  );
}
