import { getMessages, mSource, msg } from "gt-react";

let m = mSource;
if (typeof window !== "undefined") {
  void getMessages().then((resolved) => {
    m = resolved;
  });
}

export const OPENBUA_CURSOR_BASE64 =
  "data:image/png;base64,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";

export interface CursorPoint {
  readonly x: number;
  readonly y: number;
}

export type CursorActionKind =
  | "click"
  | "scroll"
  | "fill"
  | "type"
  | "key"
  | "clipboard"
  | "upload"
  | "inspect"
  | "navigate"
  | "wait";

export interface CursorAnimatePayload {
  readonly kind: CursorActionKind;
  readonly x?: number;
  readonly y?: number;
  readonly direction?: "up" | "down" | "top" | "bottom" | "element";
  readonly label?: string;
  readonly clickCount?: number;
  readonly shiftKey?: boolean;
  readonly atBoundary?: boolean;
  readonly durationMs?: number;
}

const STYLE_ID = "buabot-mini-desktop-cursor-styles";
const IDLE_FADE_MS = 4200;

function ensureCursorStyles(): void {
  if (typeof document === "undefined" || document.getElementById(STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `
    @keyframes openbuaRippleOuter {
      0% { opacity: 0.92; transform: translate(-50%, -50%) scale(0.35); }
      55% { opacity: 0.55; transform: translate(-50%, -50%) scale(1.65); }
      100% { opacity: 0; transform: translate(-50%, -50%) scale(2.45); }
    }
    @keyframes openbuaRippleInner {
      0% { opacity: 0.95; transform: translate(-50%, -50%) scale(0.2); }
      100% { opacity: 0; transform: translate(-50%, -50%) scale(1.45); }
    }
    @keyframes openbuaTrailFade {
      0% { opacity: 0.72; stroke-dashoffset: 0; }
      100% { opacity: 0; stroke-dashoffset: -14; }
    }
    @keyframes openbuaScrollChevronDown {
      0% { opacity: 0; transform: translate(-50%, -10px) scale(0.8); }
      35% { opacity: 0.95; transform: translate(-50%, 0px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, 24px) scale(0.9); }
    }
    @keyframes openbuaScrollChevronUp {
      0% { opacity: 0; transform: translate(-50%, 10px) scale(0.8); }
      35% { opacity: 0.95; transform: translate(-50%, 0px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, -24px) scale(0.9); }
    }
    @keyframes openbuaEdgePulse {
      0% { opacity: 0; transform: scaleX(0.75); }
      35% { opacity: 0.9; transform: scaleX(1); }
      100% { opacity: 0; transform: scaleX(1.04); }
    }
    @keyframes openbuaKeyPop {
      0% { opacity: 0; transform: translate(-50%, 6px) scale(0.82); }
      24% { opacity: 1; transform: translate(-50%, -8px) scale(1.04); }
      72% { opacity: 1; transform: translate(-50%, -14px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, -24px) scale(0.94); }
    }
    @keyframes openbuaDotBounce {
      0%, 80%, 100% { transform: translateY(0); opacity: 0.45; }
      40% { transform: translateY(-3px); opacity: 1; }
    }
    @keyframes openbuaScanSweep {
      0% { opacity: 0; transform: translateY(-100%); }
      25% { opacity: 0.65; }
      100% { opacity: 0; transform: translateY(600%); }
    }
    @keyframes openbuaUploadRise {
      0% { opacity: 0; transform: translate(-50%, 12px) scale(0.85); }
      30% { opacity: 1; transform: translate(-50%, -2px) scale(1); }
      100% { opacity: 0; transform: translate(-50%, -26px) scale(0.95); }
    }
    @keyframes openbuaWaitSpin {
      0% { transform: translate(-50%, -50%) rotate(0deg); }
      100% { transform: translate(-50%, -50%) rotate(360deg); }
    }
  `;
  (document.head || document.documentElement).appendChild(style);
}

export class MiniDesktopCursorController {
  private container: HTMLElement;
  private x = 220;
  private y = 160;
  private idleTimer: number | null = null;
  private badgeTimer: number | null = null;
  private moveRafId: number | null = null;
  private moveToken = 0;

  private root: HTMLDivElement | null = null;
  private fxLayer: HTMLDivElement | null = null;
  private pointerWrap: HTMLDivElement | null = null;
  private cursorImg: HTMLImageElement | null = null;
  private badgeEl: HTMLDivElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    const rect = container.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.x = Math.round(rect.width * 0.56);
      this.y = Math.round(rect.height * 0.44);
    }
  }

  private getStageSize(): { readonly width: number; readonly height: number } {
    const rect = this.container.getBoundingClientRect();
    return {
      width: Math.max(120, rect.width || 640),
      height: Math.max(120, rect.height || 360),
    };
  }

  public mapDesktopPoint(
    desktopX: number,
    desktopY: number,
    desktopWidth = 1280,
    desktopHeight = 800,
  ): CursorPoint {
    const { width, height } = this.getStageSize();
    const safeW = Math.max(1, desktopWidth);
    const safeH = Math.max(1, desktopHeight);
    // Project into the centered aspect-fit viewport that noVNC resize=scale renders.
    const scale = Math.min(width / safeW, height / safeH);
    const renderW = safeW * scale;
    const renderH = safeH * scale;
    const offsetX = (width - renderW) / 2;
    const offsetY = (height - renderH) / 2;
    return this.clampPoint(
      offsetX + (desktopX / safeW) * renderW,
      offsetY + (desktopY / safeH) * renderH,
    );
  }

  public ensureMounted(): boolean {
    if (typeof document === "undefined" || !this.container.isConnected) return false;
    ensureCursorStyles();

    if (this.root && this.root.isConnected) return true;

    const root = document.createElement("div");
    root.dataset.buabotCursorRoot = "true";
    root.style.cssText = [
      "position: absolute",
      "inset: 0",
      "pointer-events: none",
      "z-index: 30",
      "overflow: hidden",
      "contain: layout style",
    ].join("; ");

    const fxLayer = document.createElement("div");
    fxLayer.style.cssText = "position: absolute; inset: 0; pointer-events: none; overflow: hidden;";

    const pointerWrap = document.createElement("div");
    pointerWrap.style.cssText = [
      "position: absolute",
      "left: 0",
      "top: 0",
      "pointer-events: none",
      "opacity: 0",
      "will-change: transform, opacity",
      "transition: opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)",
      `transform: translate3d(${this.x}px, ${this.y}px, 0)`,
    ].join("; ");

    const img = document.createElement("img");
    img.src = OPENBUA_CURSOR_BASE64;
    img.alt = "";
    img.style.cssText = [
      "display: block",
      "width: 28px",
      "height: 28px",
      "margin-left: -3px",
      "margin-top: -2px",
      "user-select: none",
      "filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.42))",
      "transform-origin: 4px 4px",
      "transition: transform 140ms cubic-bezier(0.22, 1, 0.36, 1)",
    ].join("; ");

    const badge = document.createElement("div");
    badge.style.cssText = [
      "position: absolute",
      "left: 20px",
      "top: 16px",
      "padding: 2px 8px",
      "border-radius: 999px",
      'font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      "font-size: 10px",
      "font-weight: 600",
      "letter-spacing: -0.02em",
      "line-height: 1.35",
      "white-space: nowrap",
      "color: #f8fafc",
      "background: rgba(15, 23, 42, 0.84)",
      "border: 1px solid rgba(255, 255, 255, 0.16)",
      "box-shadow: 0 6px 18px rgba(0, 0, 0, 0.28)",
      "backdrop-filter: blur(8px)",
      "opacity: 0",
      "transform: translateY(4px) scale(0.92)",
      "transition: opacity 180ms ease, transform 200ms cubic-bezier(0.22, 1, 0.36, 1)",
    ].join("; ");

    pointerWrap.appendChild(img);
    pointerWrap.appendChild(badge);
    root.appendChild(fxLayer);
    root.appendChild(pointerWrap);
    this.container.appendChild(root);

    this.root = root;
    this.fxLayer = fxLayer;
    this.pointerWrap = pointerWrap;
    this.cursorImg = img;
    this.badgeEl = badge;
    return true;
  }

  public show(): void {
    if (!this.ensureMounted() || !this.pointerWrap) return;
    this.pointerWrap.style.opacity = "1";
    this.resetIdleTimer();
  }

  public hide(): void {
    if (this.pointerWrap) this.pointerWrap.style.opacity = "0";
    this.clearBadge();
  }

  public setTemporarilyHidden(hidden: boolean): void {
    if (!this.root) return;
    this.root.style.visibility = hidden ? "hidden" : "visible";
  }

  public destroy(): void {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    if (this.badgeTimer !== null) window.clearTimeout(this.badgeTimer);
    if (this.moveRafId !== null) window.cancelAnimationFrame(this.moveRafId);
    this.root?.remove();
    this.root = null;
    this.fxLayer = null;
    this.pointerWrap = null;
    this.cursorImg = null;
    this.badgeEl = null;
  }

  private resetIdleTimer(): void {
    if (this.idleTimer !== null) window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (this.pointerWrap) this.pointerWrap.style.opacity = "0";
      this.clearBadge();
    }, IDLE_FADE_MS);
  }

  private showBadge(text: string, accent = "#38bdf8", durationMs = 950): void {
    if (!this.badgeEl) return;
    if (this.badgeTimer !== null) window.clearTimeout(this.badgeTimer);
    this.badgeEl.textContent = text;
    this.badgeEl.style.borderColor = `${accent}66`;
    this.badgeEl.style.boxShadow = `0 6px 18px rgba(0, 0, 0, 0.28), 0 0 12px ${accent}33`;
    this.badgeEl.style.opacity = "1";
    this.badgeEl.style.transform = "translateY(0px) scale(1)";
    this.badgeTimer = window.setTimeout(() => {
      this.clearBadge();
    }, durationMs);
  }

  private clearBadge(): void {
    if (this.badgeTimer !== null) {
      window.clearTimeout(this.badgeTimer);
      this.badgeTimer = null;
    }
    if (this.badgeEl) {
      this.badgeEl.style.opacity = "0";
      this.badgeEl.style.transform = "translateY(4px) scale(0.92)";
    }
  }

  private clampPoint(x: number, y: number): CursorPoint {
    const { width, height } = this.getStageSize();
    return {
      x: Math.max(8, Math.min(width - 8, Math.round(x))),
      y: Math.max(8, Math.min(height - 8, Math.round(y))),
    };
  }

  public moveTo(
    targetX: number,
    targetY: number,
    options: { readonly durationMs?: number; readonly trailColor?: string } = {},
  ): Promise<void> {
    if (!this.ensureMounted() || !this.pointerWrap) return Promise.resolve();
    this.show();

    const target = this.clampPoint(targetX, targetY);
    const startX = this.x;
    const startY = this.y;
    const dx = target.x - startX;
    const dy = target.y - startY;
    const dist = Math.hypot(dx, dy);

    if (this.moveRafId !== null) {
      window.cancelAnimationFrame(this.moveRafId);
      this.moveRafId = null;
    }
    const token = ++this.moveToken;

    if (dist < 4 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.x = target.x;
      this.y = target.y;
      this.pointerWrap.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
      return Promise.resolve();
    }

    const duration =
      options.durationMs ?? Math.round(Math.max(72, Math.min(175, 55 + dist * 0.14)));

    const midX = (startX + target.x) / 2;
    const midY = (startY + target.y) / 2;
    const arcOffset = Math.min(54, dist * 0.16) * (dx >= 0 ? -1 : 1);
    const normX = -dy / dist;
    const normY = dx / dist;
    const ctrlX = midX + normX * arcOffset;
    const ctrlY = midY + normY * arcOffset;

    this.spawnMotionTrail(startX, startY, ctrlX, ctrlY, target.x, target.y, options.trailColor);

    return new Promise<void>((resolve) => {
      const startTime = performance.now();
      const step = (now: number) => {
        if (token !== this.moveToken || !this.pointerWrap) {
          resolve();
          return;
        }
        const rawT = Math.max(0, Math.min(1, (now - startTime) / duration));
        const t = 1 - Math.pow(1 - rawT, 3);
        const inv = 1 - t;
        const curX = inv * inv * startX + 2 * inv * t * ctrlX + t * t * target.x;
        const curY = inv * inv * startY + 2 * inv * t * ctrlY + t * t * target.y;

        this.x = curX;
        this.y = curY;

        const tilt = Math.max(-12, Math.min(12, (dx / Math.max(80, dist)) * 10)) * (1 - rawT);
        this.pointerWrap.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;
        if (this.cursorImg) {
          this.cursorImg.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
        }

        if (rawT < 1) {
          this.moveRafId = window.requestAnimationFrame(step);
        } else {
          this.moveRafId = null;
          this.x = target.x;
          this.y = target.y;
          this.pointerWrap.style.transform = `translate3d(${target.x}px, ${target.y}px, 0)`;
          if (this.cursorImg) this.cursorImg.style.transform = "rotate(0deg)";
          resolve();
        }
      };
      this.moveRafId = window.requestAnimationFrame(step);
    });
  }

  private spawnMotionTrail(
    x0: number,
    y0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    color = "#38bdf8",
  ): void {
    if (!this.fxLayer) return;
    const { width, height } = this.getStageSize();
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", String(Math.round(width)));
    svg.setAttribute("height", String(Math.round(height)));
    svg.style.cssText =
      "position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; overflow: visible;";

    const path = document.createElementNS(ns, "path");
    path.setAttribute(
      "d",
      `M ${x0.toFixed(1)} ${y0.toFixed(1)} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`,
    );
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", "2.2");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-dasharray", "6 6");
    path.style.filter = `drop-shadow(0 0 6px ${color}aa)`;
    path.style.animation = "openbuaTrailFade 460ms ease-out forwards";

    svg.appendChild(path);
    this.fxLayer.appendChild(svg);
    window.setTimeout(() => svg.remove(), 500);
  }

  private spawnRipple(x: number, y: number, color = "#007AFF", size = 26): void {
    if (!this.fxLayer) return;
    const outer = document.createElement("div");
    outer.style.cssText = [
      "position: absolute",
      `left: ${Math.round(x)}px`,
      `top: ${Math.round(y)}px`,
      `width: ${size}px`,
      `height: ${size}px`,
      "border-radius: 50%",
      `border: 2px solid ${color}`,
      `box-shadow: 0 0 12px ${color}99, inset 0 0 6px ${color}44`,
      "pointer-events: none",
      "animation: openbuaRippleOuter 560ms cubic-bezier(0.22, 1, 0.36, 1) forwards",
    ].join("; ");

    const inner = document.createElement("div");
    inner.style.cssText = [
      "position: absolute",
      `left: ${Math.round(x)}px`,
      `top: ${Math.round(y)}px`,
      `width: ${Math.round(size * 0.55)}px`,
      `height: ${Math.round(size * 0.55)}px`,
      "border-radius: 50%",
      `background: ${color}44`,
      "pointer-events: none",
      "animation: openbuaRippleInner 420ms cubic-bezier(0.22, 1, 0.36, 1) forwards",
    ].join("; ");

    this.fxLayer.appendChild(outer);
    this.fxLayer.appendChild(inner);
    window.setTimeout(() => {
      outer.remove();
      inner.remove();
    }, 600);
  }

  private pulsePress(scale = 0.82, offsetY = 2): void {
    if (!this.cursorImg) return;
    this.cursorImg.style.transform = `translateY(${offsetY}px) scale(${scale}) rotate(-5deg)`;
    window.setTimeout(() => {
      if (this.cursorImg) {
        this.cursorImg.style.transform = "translateY(-1px) scale(1.06) rotate(0deg)";
      }
      window.setTimeout(() => {
        if (this.cursorImg) {
          this.cursorImg.style.transform = "translateY(0px) scale(1) rotate(0deg)";
        }
      }, 110);
    }, 115);
  }

  public async animateClick(
    point: CursorPoint,
    options: {
      readonly clickCount?: number;
      readonly shiftKey?: boolean;
      readonly label?: string;
    } = {},
  ): Promise<void> {
    const clickCount = Math.max(1, options.clickCount ?? 1);
    const accent = options.shiftKey ? "#a855f7" : "#007AFF";
    const label =
      options.label ??
      (options.shiftKey ? "Shift+Click" : clickCount > 1 ? "Double Click" : "Click");

    await this.moveTo(point.x, point.y, { trailColor: accent });
    this.pulsePress(0.82, 2);
    this.spawnRipple(this.x, this.y, accent, 26);
    this.showBadge(label, accent, 850);

    if (clickCount > 1) {
      window.setTimeout(() => {
        this.pulsePress(0.84, 2);
        this.spawnRipple(this.x, this.y, accent, 30);
      }, 150);
    }
  }

  public async animateScroll(
    direction: "up" | "down" | "top" | "bottom" | "element",
    options: {
      readonly x?: number;
      readonly y?: number;
      readonly label?: string;
      readonly atBoundary?: boolean;
    } = {},
  ): Promise<void> {
    const { width, height } = this.getStageSize();
    const targetX = options.x ?? Math.round(width * 0.52);
    const targetY = options.y ?? Math.round(height * 0.5);
    const isUp = direction === "up" || direction === "top";
    const accent = isUp ? "#38bdf8" : "#6366f1";

    await this.moveTo(targetX, targetY, { durationMs: 105, trailColor: accent });

    if (this.cursorImg) {
      const nudge = isUp ? -10 : 10;
      this.cursorImg.style.transform = `translateY(${nudge}px) scale(0.95)`;
      window.setTimeout(() => {
        if (this.cursorImg) this.cursorImg.style.transform = "translateY(0px) scale(1)";
      }, 280);
    }

    if (this.fxLayer && direction !== "element") {
      const symbol = direction === "top" ? "⤒" : direction === "bottom" ? "⤓" : isUp ? "▲" : "▼";
      const animName = isUp ? "openbuaScrollChevronUp" : "openbuaScrollChevronDown";
      for (let i = 0; i < 3; i++) {
        const chev = document.createElement("div");
        chev.textContent = symbol;
        chev.style.cssText = [
          "position: absolute",
          `left: ${Math.round(this.x + 12)}px`,
          `top: ${Math.round(this.y + (isUp ? -8 - i * 8 : 14 + i * 8))}px`,
          "font-size: 11px",
          "font-weight: 700",
          `color: ${accent}`,
          `text-shadow: 0 0 10px ${accent}bb`,
          "pointer-events: none",
          "opacity: 0",
          `animation: ${animName} 480ms cubic-bezier(0.22, 1, 0.36, 1) ${i * 75}ms forwards`,
        ].join("; ");
        this.fxLayer.appendChild(chev);
        window.setTimeout(() => chev.remove(), 560 + i * 75);
      }
    }

    this.spawnRipple(this.x, this.y, accent, 22);

    if (options.atBoundary && this.fxLayer) {
      const edge = document.createElement("div");
      edge.style.cssText = [
        "position: absolute",
        "left: 0",
        `top: ${isUp ? 0 : Math.max(0, Math.round(height - 4))}px`,
        "width: 100%",
        "height: 4px",
        `background: linear-gradient(90deg, transparent, ${accent}, transparent)`,
        `box-shadow: 0 0 16px ${accent}`,
        "pointer-events: none",
        "animation: openbuaEdgePulse 520ms ease forwards",
      ].join("; ");
      this.fxLayer.appendChild(edge);
      window.setTimeout(() => edge.remove(), 560);
    }

    this.showBadge(options.label ?? `Scroll ${direction}`, accent, 900);
  }

  public async animateTyping(
    mode: "fill" | "type",
    point?: CursorPoint,
    label?: string,
  ): Promise<void> {
    const accent = mode === "fill" ? "#10b981" : "#34d399";
    if (point) {
      await this.moveTo(point.x, point.y, { durationMs: 220, trailColor: accent });
    } else {
      this.show();
    }
    this.pulsePress(0.86, 1);
    this.spawnRipple(this.x, this.y, accent, 22);

    if (this.fxLayer) {
      const dots = document.createElement("div");
      dots.style.cssText = [
        "position: absolute",
        `left: ${Math.round(this.x + 16)}px`,
        `top: ${Math.round(this.y - 14)}px`,
        "display: inline-flex",
        "gap: 3px",
        "padding: 3px 6px",
        "border-radius: 999px",
        "background: rgba(15, 23, 42, 0.85)",
        `border: 1px solid ${accent}88`,
        "pointer-events: none",
      ].join("; ");
      for (let i = 0; i < 3; i++) {
        const dot = document.createElement("span");
        dot.style.cssText = [
          "width: 4px",
          "height: 4px",
          "border-radius: 50%",
          `background: ${accent}`,
          `animation: openbuaDotBounce 640ms ease-in-out ${i * 110}ms infinite`,
        ].join("; ");
        dots.appendChild(dot);
      }
      this.fxLayer.appendChild(dots);
      window.setTimeout(() => dots.remove(), 820);
    }

    this.showBadge(label ?? (mode === "fill" ? "Fill" : "Type"), accent, 900);
  }

  public animateKey(keyName: string): void {
    this.show();
    const accent = "#a78bfa";
    this.pulsePress(0.88, 1);
    if (this.fxLayer) {
      const cap = document.createElement("div");
      cap.textContent = keyName;
      cap.style.cssText = [
        "position: absolute",
        `left: ${Math.round(this.x + 14)}px`,
        `top: ${Math.round(this.y - 12)}px`,
        "padding: 3px 8px",
        "border-radius: 6px",
        "font-family: ui-monospace, SFMono-Regular, Menlo, monospace",
        "font-size: 11px",
        "font-weight: 700",
        "color: #f8fafc",
        "background: rgba(15, 23, 42, 0.92)",
        `border: 1px solid ${accent}aa`,
        `box-shadow: 0 4px 12px rgba(0,0,0,0.3), 0 0 10px ${accent}55`,
        "pointer-events: none",
        "animation: openbuaKeyPop 780ms cubic-bezier(0.22, 1, 0.36, 1) forwards",
      ].join("; ");
      this.fxLayer.appendChild(cap);
      window.setTimeout(() => cap.remove(), 820);
    }
    this.showBadge(`Key: ${keyName}`, accent, 850);
  }

  public animateInspect(label = m(msg`Inspecting`)): void {
    this.show();
    const accent = "#06b6d4";
    if (this.fxLayer) {
      const bar = document.createElement("div");
      bar.style.cssText = [
        "position: absolute",
        "left: 0",
        "top: 0",
        "width: 100%",
        "height: 22%",
        `background: linear-gradient(180deg, transparent, ${accent}33, transparent)`,
        "pointer-events: none",
        "animation: openbuaScanSweep 700ms ease-out forwards",
      ].join("; ");
      this.fxLayer.appendChild(bar);
      window.setTimeout(() => bar.remove(), 750);
    }
    this.showBadge(label, accent, 850);
  }

  public animateUpload(label = m(msg`Upload`)): void {
    this.show();
    const accent = "#f59e0b";
    if (this.fxLayer) {
      const chip = document.createElement("div");
      chip.textContent = label;
      chip.style.cssText = [
        "position: absolute",
        `left: ${Math.round(this.x)}px`,
        `top: ${Math.round(this.y - 10)}px`,
        "padding: 3px 9px",
        "border-radius: 999px",
        "font-size: 10px",
        "font-weight: 600",
        "color: #fef3c7",
        "background: rgba(15, 23, 42, 0.9)",
        `border: 1px solid ${accent}aa`,
        "pointer-events: none",
        "animation: openbuaUploadRise 760ms ease-out forwards",
      ].join("; ");
      this.fxLayer.appendChild(chip);
      window.setTimeout(() => chip.remove(), 800);
    }
    this.showBadge(label, accent, 900);
  }

  public animateNavigate(label = m(msg`Navigate`)): void {
    const { width } = this.getStageSize();
    const accent = "#3b82f6";
    void this.moveTo(Math.round(width * 0.5), 24, { durationMs: 220, trailColor: accent }).then(
      () => {
        this.spawnRipple(this.x, this.y, accent, 24);
        this.showBadge(label, accent, 1000);
      },
    );
  }

  public animateWait(durationMs = 900, label = m(msg`Waiting`)): void {
    this.show();
    const accent = "#94a3b8";
    if (this.fxLayer) {
      const ring = document.createElement("div");
      ring.style.cssText = [
        "position: absolute",
        `left: ${Math.round(this.x)}px`,
        `top: ${Math.round(this.y)}px`,
        "width: 24px",
        "height: 24px",
        "border-radius: 50%",
        `border: 2px solid ${accent}44`,
        `border-top-color: ${accent}`,
        "pointer-events: none",
        "animation: openbuaWaitSpin 700ms linear infinite",
      ].join("; ");
      this.fxLayer.appendChild(ring);
      window.setTimeout(() => ring.remove(), Math.max(400, Math.min(2500, durationMs)));
    }
    this.showBadge(label, accent, Math.max(700, Math.min(2000, durationMs)));
  }

  public async handleAction(payload: CursorAnimatePayload): Promise<void> {
    const pt =
      typeof payload.x === "number" && typeof payload.y === "number"
        ? { x: payload.x, y: payload.y }
        : undefined;

    switch (payload.kind) {
      case "click":
        await this.animateClick(pt ?? { x: this.x, y: this.y }, {
          ...(payload.clickCount !== undefined ? { clickCount: payload.clickCount } : {}),
          ...(payload.shiftKey !== undefined ? { shiftKey: payload.shiftKey } : {}),
          ...(payload.label !== undefined ? { label: payload.label } : {}),
        });
        break;
      case "scroll":
        await this.animateScroll(payload.direction ?? "down", {
          ...(pt ? { x: pt.x, y: pt.y } : {}),
          ...(payload.label !== undefined ? { label: payload.label } : {}),
          ...(payload.atBoundary !== undefined ? { atBoundary: payload.atBoundary } : {}),
        });
        break;
      case "fill":
      case "type":
        await this.animateTyping(payload.kind, pt, payload.label);
        break;
      case "key":
        this.animateKey(payload.label ?? "Enter");
        break;
      case "clipboard":
        this.show();
        this.spawnRipple(this.x, this.y, "#f472b6", 24);
        this.showBadge(payload.label ?? "Clipboard", "#f472b6", 850);
        break;
      case "upload":
        this.animateUpload(payload.label ?? "Upload");
        break;
      case "inspect":
        this.animateInspect(payload.label ?? "Inspect");
        break;
      case "navigate":
        this.animateNavigate(payload.label ?? "Navigate");
        break;
      case "wait":
        this.animateWait(payload.durationMs ?? 900, payload.label ?? "Waiting");
        break;
    }
  }
}
