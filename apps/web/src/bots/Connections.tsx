import { useEffect, useState } from "react";
import { useGT } from "gt-react";
import { RadioIcon, Settings2Icon, SmartphoneIcon } from "lucide-react";
import { apiJson, type BotRecord } from "./types";
import { BotDevicesPanel } from "./BotDevicesPanel";
import { MiniDesktopPreview } from "./MiniDesktopPreview";

type LinkState = { personal?: boolean; phone?: string; challenge?: string };
type Recording = {
  recording?: boolean;
  count?: number;
  example?: string;
  frames?: { at: number; image: string }[];
};
async function request(
  id: string,
  action: string,
  params: Record<string, unknown> = {},
  signal?: AbortSignal,
) {
  const data = await apiJson<
    LinkState & {
      error?: string;
      code?: string;
      answer?: string;
      value?: Recording & { frame?: string };
    }
  >("/bots/" + encodeURIComponent(id) + "/connections", {
    method: "POST",
    body: JSON.stringify({ action, ...params }),
    signal: signal ?? null,
  });
  if (data.error) throw new Error(data.error);
  return data;
}

function ChromePreview({ id }: { id: string }) {
  const gt = useGT();
  const [frame, setFrame] = useState<string>();
  const [error, setError] = useState("");
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- subscribe only while the preview is mounted and visible
  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      if (!document.hidden) {
        try {
          const result = await request(id, "preview", {}, controller.signal);
          setFrame(result.value?.frame);
          setError("");
        } catch (e) {
          setError(e instanceof Error ? e.message : String(e));
          setFrame(undefined);
        }
      }
      if (!controller.signal.aborted) timer = window.setTimeout(refresh, 1100);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [id]);
  return (
    <div className="grid h-full min-h-0 place-items-center bg-muted/20 p-3 text-center text-xs text-muted-foreground">
      {frame ? (
        <img
          alt={gt`Live Chrome preview`}
          className="max-h-full w-full object-contain"
          src={frame}
        />
      ) : (
        error || gt`Waiting for a web page in the paired window`
      )}
    </div>
  );
}

export function BotComputer({ bot, isResizing }: { bot: BotRecord; isResizing: boolean }) {
  const gt = useGT();
  const [links, setLinks] = useState<LinkState>({});
  const [form, setForm] = useState<"settings" | "record" | "devices" | null>(null);
  const [code, setCode] = useState(""),
    [key, setKey] = useState(""),
    [goal, setGoal] = useState(""),
    [reason, setReason] = useState("");
  const [record, setRecord] = useState<Recording>({});
  const [excerpts, setExcerpts] = useState(false);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [answer, setAnswer] = useState("");
  const id = bot.id;
  const embedded = bot.desktop.osPlatform === "windows-native";
  const [copied, setCopied] = useState(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- follow the server's phone pairing session
  useEffect(() => {
    const ac = new AbortController();
    const read = () => {
      void request(id, "status", {}, ac.signal)
        .then(setLinks)
        .catch((e) => {
          if (!ac.signal.aborted) setError(e instanceof Error ? e.message : String(e));
        });
    };
    read();
    const timer =
      form === "settings"
        ? window.setInterval(() => {
            if (!document.hidden) read();
          }, 4000)
        : undefined;
    return () => {
      ac.abort();
      window.clearInterval(timer);
    };
  }, [id, form]);
  async function act(action: string, name?: string) {
    setError("");
    setBusy(true);
    setAnswer("");
    try {
      const data = await request(
        id,
        action,
        action === "whatsapp"
          ? { key }
          : action === "workflow"
            ? { name, goal, reason, excerpts }
            : {},
      );
      if (action === "workflow") setRecord(data.value ?? {});
      if (data.answer) setAnswer(data.answer);
      if (action === "pair" || action === "disconnect") {
        setCopied(false);
        setCode(data.code ?? "");
        setRecord({});
      }
      if (action === "whatsapp") setKey("");
      setLinks(await request(id, "status"));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  const button =
    "flex items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs font-medium hover:bg-muted disabled:opacity-50";
  const headerPill =
    "buabot-glass-pill flex items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground/90 hover:text-foreground disabled:opacity-50";
  const input = "w-full rounded-lg border border-border bg-background px-3 py-2 text-xs";

  const actionPills = (
    <>
      <button
        type="button"
        data-active={form === "record" ? "true" : "false"}
        className={headerPill}
        onClick={() => {
          setForm(form === "record" ? null : "record");
          if (form !== "record") void act("workflow", "read");
        }}
      >
        <RadioIcon className="size-3" />
        {record.recording ? gt`Recording` : gt`Workflows`}
      </button>
      <button
        type="button"
        data-active={form === "devices" ? "true" : "false"}
        className={headerPill}
        onClick={() => setForm(form === "devices" ? null : "devices")}
      >
        <SmartphoneIcon className="size-3" />
        {bot.desktop.deviceTarget ? bot.desktop.deviceTarget.name : gt`Devices`}
      </button>
      <button
        type="button"
        data-active={form === "settings" ? "true" : "false"}
        className={headerPill}
        onClick={() => setForm(form === "settings" ? null : "settings")}
      >
        <Settings2Icon className="size-3" />
        {gt`Connections`}
      </button>
    </>
  );

  const drawer = form ? (
    <fieldset
      disabled={busy}
      className="max-h-[55%] shrink-0 space-y-3 overflow-auto border-b border-border bg-muted/20 p-4 text-xs"
    >
      {form === "devices" ? (
        <BotDevicesPanel bot={bot} />
      ) : form === "settings" ? (
        <>
          {embedded ? (
            <p>{gt`OpenBUA runs inside this bot. Use Take Control to sign in. Your personal Chrome stays separate.`}</p>
          ) : (
            <>
              <strong>{gt`Use signed-in Chrome`}</strong>
              <p className="text-muted-foreground">
                {gt`Paste the code in OpenBUA Settings → MCP on this computer. Each bot gets a separate window. Passwords and cookies stay in Chrome.`}
              </p>
              {code && (
                <div className="flex gap-2">
                  <input
                    className={input}
                    readOnly
                    type="password"
                    autoComplete="off"
                    aria-label={gt`Pairing code`}
                    value={code}
                    onFocus={(e) => e.target.select()}
                    onClick={(e) => e.currentTarget.select()}
                  />
                  <button
                    className={button}
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(code)
                        .then(() => setCopied(true))
                        .catch((e) => setError(e instanceof Error ? e.message : String(e)))
                    }
                  >
                    {copied ? gt`Copied` : gt`Copy`}
                  </button>
                </div>
              )}
              <div className="flex gap-2">
                <button className={button} onClick={() => act("pair")}>
                  {links.personal ? gt`Replace pairing` : gt`Get pairing code`}
                </button>
                {links.personal && (
                  <button className={button} onClick={() => act("disconnect")}>
                    {gt`Return to mini-desktop`}
                  </button>
                )}
              </div>
            </>
          )}
          <hr />
          <strong>{gt`WhatsApp agent`}</strong>
          <p>
            {gt`Use a separate agent key for each bot. Paired requests run with this chat’s permissions. Restarting the server disconnects WhatsApp.`}
          </p>
          {links.phone && <p>{links.phone}</p>}
          {links.challenge && <p>{gt`Send ${links.challenge} in your agent chat.`}</p>}
          {links.phone ? (
            <button className={button} onClick={() => act("unlink")}>
              {gt`Disconnect WhatsApp`}
            </button>
          ) : (
            <>
              <input
                type="password"
                autoComplete="off"
                className={input}
                value={key}
                placeholder={gt`WhatsApp agent API key`}
                onChange={(e) => setKey(e.target.value)}
              />
              <button disabled={!key.trim()} className={button} onClick={() => act("whatsapp")}>
                {gt`Pair WhatsApp`}
              </button>
            </>
          )}
        </>
      ) : (
        <>
          {record.recording ? (
            <>
              <strong>{gt`Recording this browser window`}</strong>
              <input
                className={input}
                value={reason}
                placeholder={gt`Reason for waiting, such as a verification prompt`}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["mark", gt`Mark wait`],
                    ["frame", gt`Save frame`],
                    ["stop", gt`Stop and save`],
                    ["cancel", gt`Discard`],
                  ] as const
                ).map(([name, label]) => (
                  <button className={button} key={name} onClick={() => act("workflow", name)}>
                    {label}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              <p>
                {gt`Record actions and labels across this window. Saving replaces the previous example. Avoid private pages.`}
              </p>
              <input
                className={input}
                value={goal}
                placeholder={gt`Optional goal or repeat rule`}
                onChange={(e) => setGoal(e.target.value)}
              />
              <label className="block">
                <input
                  type="checkbox"
                  checked={excerpts}
                  onChange={(e) => setExcerpts(e.target.checked)}
                />{" "}
                {gt`Include short copy and paste excerpts`}
              </label>
              <div className="flex flex-wrap gap-2">
                <button className={button} onClick={() => act("workflow", "start")}>
                  {gt`Record workflow`}
                </button>
                {record.example && (
                  <>
                    <button className={button} onClick={() => act("run")}>
                      {gt`Run with this bot`}
                    </button>
                    <button className={button} onClick={() => act("workflow", "delete")}>
                      {gt`Delete`}
                    </button>
                  </>
                )}
              </div>
              {record.example && (
                <details>
                  <summary>{gt`Review actions and timing`}</summary>
                  <pre className="whitespace-pre-wrap break-words">{record.example}</pre>
                  {record.frames?.map((frame, index) =>
                    frame.image.startsWith("data:image/jpeg;base64,") ? (
                      <img
                        key={frame.at}
                        src={frame.image}
                        className="my-2 w-full"
                        alt={gt`Preview` + " " + (index + 1)}
                      />
                    ) : null,
                  )}
                </details>
              )}
            </>
          )}
          {answer && <p>{answer}</p>}
        </>
      )}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  ) : null;

  if (links.personal && !embedded) {
    return (
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex items-center justify-between gap-2 overflow-x-auto border-b border-border px-3 py-1.5 text-xs">
          <span className="truncate font-mono text-2xs font-medium text-foreground">
            {gt`Personal Chrome`}
          </span>
          <div className="flex shrink-0 items-center gap-1.5">{actionPills}</div>
        </div>
        {drawer}
        <div className="min-h-0 flex-1">
          <ChromePreview id={id} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <MiniDesktopPreview
        bot={bot}
        isResizing={isResizing}
        headerActions={actionPills}
        headerDrawer={drawer}
      />
    </div>
  );
}
