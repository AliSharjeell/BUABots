import * as Effect from "effect/Effect";
import type { AguiJsonResult } from "./AguiBridge.ts";
import { parseJsonOrNull } from "./jsonCodec.ts";

export const desktopReply = Effect.fn("BrowserConnections.desktopReply")(function* (
  res: AguiJsonResult<Record<string, unknown>>,
): Effect.fn.Return<{ value?: unknown; error?: string }> {
  if (res.status === 404) return { error: "Start this bot’s mini-desktop or connect Chrome." };
  if (res.status === 409)
    return { error: "Another agent is using this desktop. Wait for it to finish." };
  if (res.status === 423)
    return { error: "This desktop is waiting for you. Resume it after completing the prompt." };
  if (!res.ok) return { error: res.error || "The desktop service did not respond." };
  const data = res.data;
  if (data?.timed_out)
    return { error: "The browser timed out. Check the page before repeating the action." };
  if (data?.truncated)
    return {
      error: "The browser result was too large. Request fewer items or a smaller recording.",
    };
  const result = typeof data?.stdout === "string" ? yield* parseJsonOrNull(data.stdout) : null;
  if (result && typeof result === "object") {
    if ("error" in result && typeof result.error === "string") return { error: result.error };
    if ("value" in result) return { value: result.value };
  }
  const stderr = typeof data?.stderr === "string" ? data.stderr : "";
  if (stderr.includes("MODULE_NOT_FOUND") || stderr.includes("node: command not found")) {
    return {
      error:
        "The desktop is running. Install OpenBUA and Node on its Linux host, then restart the mini-desktop.",
    };
  }
  return {
    error:
      "The desktop is running, but OpenBUA is unavailable. Check the pinned OpenBUA tab or restart the mini-desktop.",
  };
});
