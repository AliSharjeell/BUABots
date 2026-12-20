import { useEffect, useState } from "react";
import { useGT } from "gt-react";
import {
  CheckIcon,
  DownloadIcon,
  PlayIcon,
  RefreshCwIcon,
  SmartphoneIcon,
  SquareIcon,
} from "lucide-react";

import { useBotStore } from "./botStore";
import {
  buabotApi,
  buabotApiUrl,
  type BotMobileDeviceTarget,
  type BotRecord,
  type MobileDeviceInfo,
} from "./types";

export function BotDevicesPanel({ bot }: { readonly bot: BotRecord }) {
  const gt = useGT();
  const updateBot = useBotStore((s) => s.updateBot);
  const [devices, setDevices] = useState<ReadonlyArray<MobileDeviceInfo>>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creatingAvd, setCreatingAvd] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [harnesses, setHarnesses] = useState<{
    readonly recommended_android?: string;
    readonly recommended_ios?: string;
  } | null>(null);
  const [iosUsbHint, setIosUsbHint] = useState<string | null>(null);
  const [previewDevice, setPreviewDevice] = useState<MobileDeviceInfo | null>(null);
  const [frameTick, setFrameTick] = useState(0);

  const bound = bot.desktop.deviceTarget ?? null;
  const isMacSession =
    bot.desktop.osPlatform === "macos-wsm" || bot.desktop.osPlatform === "macos-native";

  const sessionScope = isMacSession && bot.liveDesktop ? bot.desktop.sessionName : undefined;

  const scanDevices = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await buabotApi.listDevices(sessionScope);
      setDevices(res.devices ?? []);
      setHarnesses(res.harnesses ?? null);
      setIosUsbHint(res.ios_usb?.installed ? null : (res.ios_usb?.install_hint ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- scan attached Android/iOS devices when the Devices panel opens
  useEffect(() => {
    let active = true;
    void buabotApi
      .listDevices(sessionScope)
      .then((res) => {
        if (!active) return;
        setDevices(res.devices ?? []);
        setHarnesses(res.harnesses ?? null);
        setIosUsbHint(res.ios_usb?.installed ? null : (res.ios_usb?.install_hint ?? null));
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, [sessionScope]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- poll 480p mobile frame only while a device preview is actively open and tab is visible
  useEffect(() => {
    if (!previewDevice) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setFrameTick((t) => t + 1);
    }, 1100);
    return () => window.clearInterval(timer);
  }, [previewDevice]);

  const handleDownloadLiteAndroid = async () => {
    setCreatingAvd(true);
    setError(null);
    setStatusNote(gt("Downloading lightweight Android x86_64 image (1.5 GB RAM profile)..."));
    try {
      const res = await buabotApi.createLightweightAndroidAvd({
        name: "buabot_lite_android",
        ramMb: 1536,
      });
      setStatusNote(
        gt("Created {name} ({resolution}, {ram} MiB RAM).", {
          name: res.avd_name ?? "buabot_lite_android",
          resolution: res.resolution ?? "720x1280",
          ram: String(res.ram_mb ?? 1536),
        }),
      );
      await scanDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatusNote(null);
    } finally {
      setCreatingAvd(false);
    }
  };

  const handleBootDevice = async (device: MobileDeviceInfo) => {
    setBusyId(device.id);
    setError(null);
    try {
      if (device.platform === "android" && device.avd_name) {
        await buabotApi.bootAndroidAvd(device.avd_name, 1536);
        setStatusNote(gt("Booting {name} in lightweight mode (1536 MiB RAM)...", { name: device.name }));
      } else if (device.platform === "ios" && device.udid) {
        await buabotApi.bootSimulator(bot.id, device.udid);
        setStatusNote(gt("Booted iOS Simulator {name}.", { name: device.name }));
      }
      window.setTimeout(() => void scanDevices(), 1800);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleStopDevice = async (device: MobileDeviceInfo) => {
    if (device.platform !== "android" || !device.serial) return;
    setBusyId(device.id);
    setError(null);
    try {
      await buabotApi.stopAndroidDevice(device.serial);
      if (previewDevice?.id === device.id) setPreviewDevice(null);
      await scanDevices();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleBindDevice = async (device: MobileDeviceInfo | null) => {
    setBusyId(device?.id ?? "unbind");
    setError(null);
    try {
      const target: BotMobileDeviceTarget | null = device
        ? {
            id: device.id,
            platform: device.platform,
            kind: device.kind,
            name: device.name,
            ...(device.serial ? { serial: device.serial } : {}),
            ...(device.udid ? { udid: device.udid } : {}),
            ...(device.avd_name ? { avdName: device.avd_name } : {}),
            ...(device.harness ? { harness: device.harness } : {}),
          }
        : null;
      await updateBot(bot.id, { desktop: { ...bot.desktop, deviceTarget: target } });
      setStatusNote(
        target
          ? gt("Assigned {name} to {bot}.", { name: target.name, bot: bot.name })
          : gt("Unbound mobile device from {bot}.", { bot: bot.name }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const previewUrl = (() => {
    if (!previewDevice) return null;
    if (previewDevice.platform === "android" && previewDevice.serial) {
      return buabotApiUrl(
        `/devices/android/${encodeURIComponent(previewDevice.serial)}/screenshot?max_width=480&t=${frameTick}`,
      );
    }
    if (previewDevice.platform === "ios" && previewDevice.kind === "physical" && previewDevice.udid) {
      return buabotApiUrl(
        `/devices/ios-usb/${encodeURIComponent(previewDevice.udid)}/screenshot?max_width=480&t=${frameTick}`,
      );
    }
    if (previewDevice.platform === "ios" && previewDevice.udid) {
      return buabotApiUrl(
        `/bots/${encodeURIComponent(bot.id)}/desktop/simulators/${encodeURIComponent(previewDevice.udid)}/screenshot?max_width=480&t=${frameTick}`,
      );
    }
    return null;
  })();

  const btn =
    "inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2 py-1 text-2xs font-medium hover:bg-muted disabled:opacity-50";

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <SmartphoneIcon className="size-3.5 text-muted-foreground" />
          <strong>{gt("Android & iOS Devices")}</strong>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={creatingAvd}
            onClick={() => void handleDownloadLiteAndroid()}
            className={btn}
          >
            <DownloadIcon className="size-3" />
            {creatingAvd ? gt("Downloading...") : gt("Download Lightweight Android")}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void scanDevices()}
            className={btn}
          >
            <RefreshCwIcon className="size-3" />
            {loading ? gt("Scanning...") : gt("Scan")}
          </button>
        </div>
      </div>

      {harnesses ? (
        <p className="text-2xs text-muted-foreground">
          {gt("Harness: Android ({android}) · iOS ({ios})", {
            android: harnesses.recommended_android ?? "adb-uiautomator",
            ios: harnesses.recommended_ios ?? "simctl-wsm",
          })}
        </p>
      ) : null}

      {bound ? (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-2.5 py-1.5 text-2xs">
          <span>
            {gt("Assigned to {bot}: {name} ({platform})", {
              bot: bot.name,
              name: bound.name,
              platform: bound.platform,
            })}
          </span>
          <button
            type="button"
            disabled={busyId !== null}
            onClick={() => void handleBindDevice(null)}
            className={btn}
          >
            {gt("Unbind")}
          </button>
        </div>
      ) : null}

      {devices.length === 0 ? (
        <p className="text-2xs text-muted-foreground">
          {gt(
            "No Android emulators, USB phones, or iOS Simulators found yet. Click Download Lightweight Android, plug in an iPhone/Android via USB, or boot a macOS (WSM) desktop for iOS Simulators.",
          )}
        </p>
      ) : (
        <div className="space-y-1.5">
          {devices.map((d) => {
            const isBound = bound?.id === d.id;
            return (
              <div
                key={d.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background/70 px-2.5 py-1.5"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`size-1.5 rounded-full ${d.online ? "bg-success" : "bg-muted-foreground/40"}`}
                    />
                    <span className="truncate font-medium text-foreground">{d.name}</span>
                    <span className="rounded bg-muted px-1 py-0.5 font-mono text-3xs text-muted-foreground">
                      {d.platform === "ios"
                        ? d.kind === "physical"
                          ? gt("iPhone USB")
                          : gt("iOS Sim")
                        : d.kind === "physical"
                          ? gt("Android USB")
                          : gt("Android AVD")}
                    </span>
                  </div>
                  <div className="font-mono text-3xs text-muted-foreground">
                    {d.state}
                    {d.runtime ? ` · ${d.runtime}` : ""}
                    {d.serial ? ` · ${d.serial}` : ""}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {!d.online && (d.avd_name || d.udid) ? (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void handleBootDevice(d)}
                      className={btn}
                    >
                      <PlayIcon className="size-3" />
                      {gt("Boot")}
                    </button>
                  ) : null}
                  {d.online ? (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewDevice((cur) => (cur?.id === d.id ? null : d))
                      }
                      className={btn}
                    >
                      {previewDevice?.id === d.id ? gt("Hide") : gt("Preview")}
                    </button>
                  ) : null}
                  {d.online && d.platform === "android" && d.serial ? (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() => void handleStopDevice(d)}
                      className={btn}
                    >
                      <SquareIcon className="size-3" />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={busyId === d.id}
                    onClick={() => void handleBindDevice(isBound ? null : d)}
                    className={btn}
                  >
                    {isBound ? <CheckIcon className="size-3 text-success" /> : null}
                    {isBound ? gt("Assigned") : gt("Assign")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {previewDevice && previewUrl ? (
        <div className="space-y-1.5 rounded-lg border border-border bg-black/80 p-2">
          <div className="flex items-center justify-between gap-2 text-2xs text-muted-foreground">
            <span>{previewDevice.name} · 480p</span>
            {previewDevice.platform === "android" && previewDevice.serial ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void buabotApi.androidKey(previewDevice.serial!, "back")}
                  className={btn}
                >
                  {gt("Back")}
                </button>
                <button
                  type="button"
                  onClick={() => void buabotApi.androidKey(previewDevice.serial!, "home")}
                  className={btn}
                >
                  {gt("Home")}
                </button>
                <button
                  type="button"
                  onClick={() => void buabotApi.androidKey(previewDevice.serial!, "recents")}
                  className={btn}
                >
                  {gt("Recents")}
                </button>
              </div>
            ) : null}
          </div>
          <img
            src={previewUrl}
            alt={gt("Live preview of {name}", { name: previewDevice.name })}
            className="mx-auto max-h-64 rounded object-contain"
          />
        </div>
      ) : null}

      {iosUsbHint ? <p className="text-2xs text-muted-foreground">{iosUsbHint}</p> : null}
      {statusNote ? <p className="text-2xs text-foreground">{statusNote}</p> : null}
      {error ? <p className="text-2xs text-destructive">{error}</p> : null}
    </div>
  );
}
