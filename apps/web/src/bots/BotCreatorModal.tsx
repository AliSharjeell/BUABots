import { useEffect, useState } from "react";
import { T, useGT } from "gt-react";
import { CheckIcon, CopyIcon, DicesIcon, ExternalLinkIcon, MonitorIcon, XIcon } from "lucide-react";
import { renderAvatarSvg, validateAvatar, type AvatarDefinition } from "open-bot-avatar";

import { ALL_AVATAR_PRESETS, BotAvatarCanvas, resolveAvatarDefinition } from "./BotAvatarCanvas";
import { useBotStore } from "./botStore";
import {
  buabotApi,
  type BotAvatarConfig,
  type BotAvatarMaterial,
  type BotAvatarMood,
  type BotAvatarState,
  type BotDesktopOs,
  type BotRecord,
  type DesktopPlatformInfo,
} from "./types";

const OS_IDS: ReadonlyArray<BotDesktopOs> = [
  "linux",
  "windows-native",
  "macos-wsm",
  "macos-native",
  "windows-wacos",
];

const COLOR_SWATCHES = [
  "#ff6a1a",
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#ec4899",
  "#f59e0b",
  "#06b6d4",
  "#ef4444",
  "#84cc16",
  "#6366f1",
  "#14b8a6",
  "#e4e4e7",
] as const;

const PREVIEW_STATES: ReadonlyArray<BotAvatarState> = [
  "idle",
  "thinking",
  "working",
  "waiting",
  "blocked",
  "done",
];

const MATERIALS: ReadonlyArray<BotAvatarMaterial> = ["fluffy", "glass", "flat"];

const RESOLUTIONS = [
  { key: "1280x800", width: 1280, height: 800 },
  { key: "1024x640", width: 1024, height: 640 },
  { key: "1440x900", width: 1440, height: 900 },
] as const;

function defaultAvatarConfig(): BotAvatarConfig {
  const randomPreset =
    ALL_AVATAR_PRESETS[Math.floor(Math.random() * ALL_AVATAR_PRESETS.length)] ??
    ALL_AVATAR_PRESETS[0]!;
  const randomColor =
    COLOR_SWATCHES[Math.floor(Math.random() * COLOR_SWATCHES.length)] ?? "#ff6a1a";
  return {
    presetId: randomPreset.id,
    customDefinition: null,
    color: randomColor,
    eyeColor: "#151515",
    material: "fluffy",
    depth: 7,
    mood: "happy",
  };
}

function AvatarThumb({
  definition,
  color,
}: {
  readonly definition: AvatarDefinition;
  readonly color: string;
}) {
  const svg = renderAvatarSvg(definition, { color, size: 40 });
  const encoded = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  return <img src={encoded} alt={definition.name} className="size-9 object-contain" />;
}

function BotCreatorForm({
  editingBot,
  onClose,
}: {
  readonly editingBot: BotRecord | null;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const createBot = useBotStore((s) => s.createBot);
  const updateBot = useBotStore((s) => s.updateBot);

  const [name, setName] = useState(editingBot?.name ?? "");
  const [role, setRole] = useState(editingBot?.role ?? "");
  const [instructions, setInstructions] = useState(editingBot?.instructions ?? "");
  const [avatar, setAvatar] = useState<BotAvatarConfig>(
    editingBot?.avatar ?? defaultAvatarConfig(),
  );
  const [osPlatform, setOsPlatform] = useState<BotDesktopOs>(
    editingBot?.desktop.osPlatform ?? "linux",
  );
  const [sshHost, setSshHost] = useState(editingBot?.desktop.sshHost ?? "");
  const [sshPort, setSshPort] = useState(
    editingBot?.desktop.sshPort !== undefined ? String(editingBot.desktop.sshPort) : "",
  );
  const [sshUser, setSshUser] = useState(editingBot?.desktop.sshUser ?? "");
  const [platforms, setPlatforms] = useState<ReadonlyArray<DesktopPlatformInfo>>([]);
  const [defaultUrl, setDefaultUrl] = useState(editingBot?.desktop.defaultUrl ?? "");
  const [resolutionKey, setResolutionKey] = useState(
    `${editingBot?.desktop.width ?? 1280}x${editingBot?.desktop.height ?? 800}`,
  );
  const [lite, setLite] = useState(editingBot?.desktop.lite ?? false);
  const [autoStart, setAutoStart] = useState(editingBot?.desktop.autoStart ?? true);

  const [previewState, setPreviewState] = useState<BotAvatarState>("idle");
  const [tab, setTab] = useState<"gallery" | "json" | "desktop">("gallery");

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads live OS backend availability (Linux, WSM, Native macOS, WacOS) when opening the Desktop tab
  useEffect(() => {
    if (tab !== "desktop") return;
    let active = true;
    void buabotApi
      .listPlatforms()
      .then((res) => {
        if (active) setPlatforms(res.platforms ?? []);
      })
      .catch(() => {
        // Keep static OS choices when daemon is offline.
      });
    return () => {
      active = false;
    };
  }, [tab]);
  const [jsonDraft, setJsonDraft] = useState(() =>
    JSON.stringify(resolveAvatarDefinition(editingBot?.avatar ?? defaultAvatarConfig()), null, 2),
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copiedJson, setCopiedJson] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const materialLabel = (mat: BotAvatarMaterial) =>
    mat === "fluffy" ? gt`Fluffy` : mat === "glass" ? gt`Glass` : gt`Flat`;

  const handleRandomize = () => {
    const next = defaultAvatarConfig();
    const pickedMaterial = MATERIALS[Math.floor(Math.random() * MATERIALS.length)] ?? "fluffy";
    const randomized: BotAvatarConfig = {
      ...next,
      material: pickedMaterial,
      depth: 5 + Math.floor(Math.random() * 6),
    };
    setAvatar(randomized);
    setJsonDraft(JSON.stringify(resolveAvatarDefinition(randomized), null, 2));
    setJsonError(null);
  };

  const handleSelectPreset = (preset: AvatarDefinition) => {
    setAvatar((prev) => ({ ...prev, presetId: preset.id, customDefinition: null }));
    setJsonDraft(JSON.stringify(preset, null, 2));
    setJsonError(null);
  };

  const handleApplyJson = (raw: string) => {
    setJsonDraft(raw);
    try {
      const parsed: unknown = JSON.parse(raw);
      const checked = validateAvatar(parsed);
      if (!checked.ok) {
        setJsonError(checked.errors.join("; "));
        return;
      }
      setJsonError(null);
      setAvatar((prev) => ({
        ...prev,
        presetId: checked.value.id,
        customDefinition: checked.value,
      }));
    } catch (error) {
      setJsonError(error instanceof Error ? error.message : gt`Invalid JSON`);
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(resolveAvatarDefinition(avatar), null, 2));
      setCopiedJson(true);
      setTimeout(() => setCopiedJson(false), 1500);
    } catch {
      // Ignore clipboard permission errors.
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setSubmitError(gt`Please give your bot a name.`);
      return;
    }
    if (
      editingBot?.liveDesktop &&
      editingBot.desktop.osPlatform !== "windows-native" &&
      osPlatform === "windows-native"
    ) {
      setSubmitError(
        gt`Stop the running mini-desktop before switching to Windows so it won't keep using memory.`,
      );
      return;
    }
    const [wRaw, hRaw] = resolutionKey.split("x");
    const width = Number(wRaw) || 1280;
    const height = Number(hRaw) || 800;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const parsedPort = Number(sshPort);
      const payload = {
        name: trimmedName,
        role: role.trim(),
        instructions: instructions.trim(),
        avatar,
        desktop: {
          osPlatform,
          ...(sshHost.trim() ? { sshHost: sshHost.trim() } : {}),
          ...(sshPort.trim() && Number.isFinite(parsedPort) ? { sshPort: parsedPort } : {}),
          ...(sshUser.trim() ? { sshUser: sshUser.trim() } : {}),
          defaultUrl: defaultUrl.trim(),
          width,
          height,
          lite,
          autoStart,
        },
      };
      if (editingBot) {
        await updateBot(editingBot.id, payload);
      } else {
        await createBot(payload);
      }
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : String(error));
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={editingBot ? gt`Edit Bot` : gt`Create Bot`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <h2 className="text-sm font-semibold">
              {editingBot ? gt`Edit ${editingBot.name}` : <T>Create New Bot</T>}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={gt`Close`}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:grid-cols-[290px_1fr]">
          <div className="flex flex-col items-center gap-4 border-b border-border bg-background/60 p-5 md:border-r md:border-b-0">
            <div className="relative flex size-48 items-center justify-center rounded-2xl border border-border bg-gradient-to-b from-muted/50 to-background shadow-inner">
              <BotAvatarCanvas avatar={avatar} state={previewState} size={156} followPointer />
              <button
                type="button"
                onClick={handleRandomize}
                aria-label={gt`Randomize avatar`}
                className="absolute right-2.5 bottom-2.5 flex items-center gap-1 rounded-lg border border-border bg-card/90 px-2 py-1 text-2xs font-medium text-muted-foreground shadow-sm hover:text-foreground"
              >
                <DicesIcon className="size-3.5" />
                <T>Random</T>
              </button>
            </div>

            <div className="w-full space-y-1.5">
              <span className="text-2xs font-medium text-muted-foreground">
                <T>Live State Preview</T>
              </span>
              <div className="flex flex-wrap gap-1">
                {PREVIEW_STATES.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setPreviewState(item)}
                    className={`rounded-md px-2 py-0.5 text-2xs capitalize transition-colors ${
                      previewState === item
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid w-full grid-cols-2 gap-2">
              <div className="space-y-1">
                <span className="text-2xs font-medium text-muted-foreground">
                  <T>Material</T>
                </span>
                <div className="flex gap-1">
                  {MATERIALS.map((mat) => (
                    <button
                      key={mat}
                      type="button"
                      onClick={() => setAvatar((prev) => ({ ...prev, material: mat }))}
                      className={`flex-1 rounded-md py-1 text-2xs font-medium transition-colors ${
                        avatar.material === mat
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {materialLabel(mat)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-2xs font-medium text-muted-foreground">
                  <T>Mood</T>
                </span>
                <div className="flex gap-1">
                  {(["happy", "neutral"] as ReadonlyArray<BotAvatarMood>).map((mood) => (
                    <button
                      key={mood}
                      type="button"
                      onClick={() => setAvatar((prev) => ({ ...prev, mood }))}
                      className={`flex-1 rounded-md py-1 text-2xs font-medium capitalize transition-colors ${
                        avatar.mood === mood
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {mood}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="w-full space-y-1">
              <div className="flex items-center justify-between text-2xs text-muted-foreground">
                <span>
                  <T>3D Depth</T>
                </span>
                <span className="font-mono">{avatar.depth}</span>
              </div>
              <input
                type="range"
                min={0}
                max={14}
                step={1}
                value={avatar.depth}
                onChange={(event) =>
                  setAvatar((prev) => ({ ...prev, depth: Number(event.target.value) }))
                }
                className="w-full accent-primary"
              />
            </div>

            <div className="w-full space-y-1.5">
              <div className="flex items-center justify-between text-2xs text-muted-foreground">
                <span>
                  <T>Body Color</T>
                </span>
                <label className="flex cursor-pointer items-center gap-1 font-mono text-2xs">
                  <input
                    type="color"
                    value={avatar.color}
                    onChange={(event) =>
                      setAvatar((prev) => ({ ...prev, color: event.target.value }))
                    }
                    className="size-4 cursor-pointer rounded border-0 bg-transparent p-0"
                  />
                  {avatar.color}
                </label>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setAvatar((prev) => ({ ...prev, color: swatch }))}
                    aria-label={swatch}
                    className={`h-6 rounded-md border transition-transform ${
                      avatar.color.toLowerCase() === swatch.toLowerCase()
                        ? "scale-105 border-foreground ring-2 ring-primary/50"
                        : "border-white/15 hover:scale-105"
                    }`}
                    style={{ backgroundColor: swatch }}
                  />
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 p-5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="text-xs font-medium text-foreground">
                  <T>Bot Name</T>
                </span>
                <input
                  type="text"
                  required
                  placeholder={gt`Atlas, Nova, Scout`}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
              <label className="space-y-1">
                <span className="text-xs font-medium text-foreground">
                  <T>Role</T>
                </span>
                <input
                  type="text"
                  placeholder={gt`Web Research Operator`}
                  value={role}
                  onChange={(event) => setRole(event.target.value)}
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-sm text-foreground outline-none focus:border-primary"
                />
              </label>
            </div>

            <label className="space-y-1">
              <span className="text-xs font-medium text-foreground">
                <T>Instructions</T>
              </span>
              <textarea
                rows={2}
                value={instructions}
                onChange={(event) => setInstructions(event.target.value)}
                placeholder={gt`Describe what this bot specializes in inside its mini-desktop...`}
                className="w-full resize-none rounded-lg border border-input bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-primary"
              />
            </label>

            <div className="flex items-center gap-1 border-b border-border pb-2">
              <button
                type="button"
                onClick={() => setTab("gallery")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  tab === "gallery"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {gt`Avatar Shapes (${ALL_AVATAR_PRESETS.length})`}
              </button>
              <button
                type="button"
                onClick={() => setTab("json")}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  tab === "json"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <T>Custom JSON</T>
              </button>
              <button
                type="button"
                onClick={() => setTab("desktop")}
                className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  tab === "desktop"
                    ? "bg-muted text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <MonitorIcon className="size-3.5" />
                <T>Mini-Desktop</T>
              </button>
            </div>

            {tab === "gallery" ? (
              <div className="grid max-h-56 grid-cols-4 gap-2 overflow-y-auto pr-1 sm:grid-cols-5">
                {ALL_AVATAR_PRESETS.map((preset) => {
                  const selected = !avatar.customDefinition && avatar.presetId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleSelectPreset(preset)}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center transition-colors ${
                        selected
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-border bg-background/60 text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                      }`}
                    >
                      <AvatarThumb definition={preset} color={avatar.color} />
                      <span className="w-full truncate text-2xs font-medium">{preset.name}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}

            {tab === "json" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-2xs text-muted-foreground">
                    <T>Paste any valid open-bot-avatar JSON spec (0 0 100 100 SVG path + eyes).</T>
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyJson}
                    className="flex items-center gap-1 rounded-md border border-border px-2 py-0.5 text-2xs text-muted-foreground hover:text-foreground"
                  >
                    {copiedJson ? (
                      <CheckIcon className="size-3 text-success" />
                    ) : (
                      <CopyIcon className="size-3" />
                    )}
                    {copiedJson ? gt`Copied` : gt`Copy JSON`}
                  </button>
                </div>
                <textarea
                  rows={8}
                  value={jsonDraft}
                  onChange={(event) => handleApplyJson(event.target.value)}
                  spellCheck={false}
                  className="w-full rounded-lg border border-input bg-background p-2.5 font-mono text-2xs text-foreground outline-none focus:border-primary"
                />
                {jsonError ? (
                  <p className="text-2xs text-destructive">{jsonError}</p>
                ) : (
                  <p className="text-2xs text-success">
                    <T>Valid open-bot-avatar definition.</T>
                  </p>
                )}
              </div>
            ) : null}

            {tab === "desktop" ? (
              <div className="space-y-3 rounded-xl border border-border bg-background/50 p-3.5">
                <div className="space-y-1.5">
                  <span className="text-xs font-medium">
                    <T>Computer OS / Runtime</T>
                  </span>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {OS_IDS.map((osId) => {
                      const opt =
                        osId === "linux"
                          ? {
                              id: osId,
                              label: gt`Linux (WSL2 / X11)`,
                              subtitle: gt`OpenBUA + Linux apps`,
                            }
                          : osId === "windows-native"
                            ? {
                                id: osId,
                                label: gt`Windows host`,
                                subtitle: gt`Current profile · New windows without WSL`,
                              }
                            : osId === "macos-wsm"
                              ? {
                                  id: osId,
                                  label: gt`macOS (WSM)`,
                                  subtitle: gt`Xcode, iOS Simulator & Mac apps on Windows`,
                                }
                              : osId === "macos-native"
                                ? {
                                    id: osId,
                                    label: gt`Native macOS`,
                                    subtitle: gt`Local Mac or SSH Mac · Xcode & iOS`,
                                  }
                                : {
                                    id: osId,
                                    label: gt`Windows + WacOS`,
                                    subtitle: gt`Liquid Glass macOS shell on Windows 11`,
                                  };
                      const info = platforms.find((p) => p.id === opt.id);
                      const selected = osPlatform === opt.id;
                      const badge = info
                        ? info.running
                          ? gt`Ready`
                          : info.installed
                            ? gt`Stopped`
                            : gt`Setup`
                        : null;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setOsPlatform(opt.id);
                            if (opt.id === "macos-wsm") {
                              if (!sshHost) setSshHost(info?.ssh_host ?? "127.0.0.1");
                              if (!sshPort) setSshPort(String(info?.ssh_port ?? 2222));
                              if (!sshUser) setSshUser(info?.ssh_user ?? "wsm");
                            }
                          }}
                          className={`flex flex-col items-start gap-0.5 rounded-lg border p-2.5 text-left transition-colors ${
                            selected
                              ? "border-primary bg-primary/10 text-foreground"
                              : "border-border bg-background/70 text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                          }`}
                        >
                          <div className="flex w-full items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground">{opt.label}</span>
                            {badge ? (
                              <span
                                className={`rounded-full px-1.5 py-0.5 text-3xs font-medium ${
                                  info?.running
                                    ? "bg-success/15 text-success"
                                    : "bg-muted text-muted-foreground"
                                }`}
                              >
                                {badge}
                              </span>
                            ) : null}
                          </div>
                          <span className="text-2xs text-muted-foreground">{opt.subtitle}</span>
                        </button>
                      );
                    })}
                  </div>
                  {osPlatform === "windows-native" && (
                    <p className="text-xs text-muted-foreground">
                      <T>
                        Uses your Windows account, default browser and real pointer. The bot can
                        bring windows forward. Stop detaches control and leaves windows open. Pair
                        Chrome for OpenBUA tools.
                      </T>
                    </p>
                  )}
                  {(() => {
                    const activeInfo = platforms.find((p) => p.id === osPlatform);
                    if (!activeInfo || activeInfo.running) return null;
                    return (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-2xs text-muted-foreground">
                        <span>{activeInfo.setup_hint}</span>
                        {activeInfo.download_url ? (
                          <a
                            href={activeInfo.download_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                          >
                            <T>Download</T>
                            <ExternalLinkIcon className="size-3" />
                          </a>
                        ) : null}
                      </div>
                    );
                  })()}
                </div>

                {osPlatform === "macos-wsm" || osPlatform === "macos-native" ? (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <label className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">
                        <T>SSH Host (blank for local Mac)</T>
                      </span>
                      <input
                        type="text"
                        value={sshHost}
                        onChange={(event) => setSshHost(event.target.value)}
                        placeholder={osPlatform === "macos-wsm" ? "127.0.0.1" : "100.x.y.z"}
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-2xs outline-none focus:border-primary"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">
                        <T>SSH Port</T>
                      </span>
                      <input
                        type="text"
                        value={sshPort}
                        onChange={(event) => setSshPort(event.target.value)}
                        placeholder={osPlatform === "macos-wsm" ? "2222" : "22"}
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-2xs outline-none focus:border-primary"
                      />
                    </label>
                    <label className="space-y-1">
                      <span className="text-2xs font-medium text-muted-foreground">
                        <T>SSH User</T>
                      </span>
                      <input
                        type="text"
                        value={sshUser}
                        onChange={(event) => setSshUser(event.target.value)}
                        placeholder={osPlatform === "macos-wsm" ? "wsm" : "user"}
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 font-mono text-2xs outline-none focus:border-primary"
                      />
                    </label>
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="space-y-1">
                    <span className="text-xs font-medium">
                      <T>Startup URL</T>
                    </span>
                    <input
                      type="text"
                      value={defaultUrl}
                      onChange={(event) => setDefaultUrl(event.target.value)}
                      placeholder={
                        osPlatform === "windows-native"
                          ? "about:blank"
                          : gt`None (open mini-desktop only)`
                      }
                      className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                    />
                  </label>
                  {osPlatform !== "windows-native" && (
                    <label className="space-y-1">
                      <span className="text-xs font-medium">
                        <T>Resolution</T>
                      </span>
                      <select
                        value={resolutionKey}
                        onChange={(event) => setResolutionKey(event.target.value)}
                        className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs outline-none focus:border-primary"
                      >
                        {RESOLUTIONS.map((res) => (
                          <option key={res.key} value={res.key}>
                            {res.key}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap gap-4 pt-1 text-xs">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={autoStart}
                      onChange={(event) => setAutoStart(event.target.checked)}
                      className="accent-primary"
                    />
                    <span>
                      <T>Auto-boot mini-desktop on create</T>
                    </span>
                  </label>
                  {osPlatform !== "windows-native" && (
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={lite}
                        onChange={(event) => setLite(event.target.checked)}
                        className="accent-primary"
                      />
                      <span>
                        <T>Low-RAM Lite Mode</T>
                      </span>
                    </label>
                  )}
                </div>
              </div>
            ) : null}

            {submitError ? <p className="text-xs text-destructive">{submitError}</p> : null}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-border px-3.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <T>Cancel</T>
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {submitting
              ? editingBot
                ? gt`Saving...`
                : gt`Creating...`
              : editingBot
                ? gt`Save Bot`
                : gt`Create Bot`}
          </button>
        </div>
      </form>
    </div>
  );
}

export function BotCreatorModal() {
  const creatorOpen = useBotStore((s) => s.creatorOpen);
  const editingBotId = useBotStore((s) => s.editingBotId);
  const bots = useBotStore((s) => s.bots);
  const closeCreator = useBotStore((s) => s.closeCreator);

  if (!creatorOpen) return null;
  const editingBot = editingBotId ? (bots.find((b) => b.id === editingBotId) ?? null) : null;

  return (
    <BotCreatorForm key={editingBot?.id ?? "new"} editingBot={editingBot} onClose={closeCreator} />
  );
}
