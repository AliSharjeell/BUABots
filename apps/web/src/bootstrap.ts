import { showBootError } from "./lib/bootError";
import { chunkLoadState, handleChunkLoadErrors } from "./lib/chunkReloadGuard";

handleChunkLoadErrors();

// Safari has no Symbol.dispose, so a lowered `using` finds no disposer there and throws.
for (const name of ["dispose", "asyncDispose"] as const) {
  if (!(name in Symbol)) {
    Object.defineProperty(Symbol, name, { value: Symbol.for(`Symbol.${name}`) });
  }
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  if (window.desktopBridge !== undefined) {
    document.documentElement.dataset.buabotGlass = "true";
  }
  const syncGlisseTheme = () => {
    document.documentElement.dataset.theme = document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";
  };
  syncGlisseTheme();
  new MutationObserver(syncGlisseTheme).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
}

// Shared dev chunks need the React refresh preamble first. Catch failures before React mounts.
export const boot = import("./main")
  .then(({ startup }) => startup)
  .catch((error: unknown) => {
    if (!chunkLoadState.reloadScheduled) showBootError(error);
  });
