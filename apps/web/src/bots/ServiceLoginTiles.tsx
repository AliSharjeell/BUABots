// oxlint-disable shadcn/no-raw-colors -- official brand SVG marks (LinkedIn, WhatsApp, Gmail, Instagram) require exact brand palette colors.
import { useGT } from "gt-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { useBotStore } from "./botStore";

export interface QuickLoginService {
  readonly id: "linkedin" | "whatsapp" | "gmail" | "x" | "instagram";
  readonly url: string;
}

export const QUICK_LOGIN_SERVICES_TOP: ReadonlyArray<QuickLoginService> = [
  { id: "linkedin", url: "https://www.linkedin.com/login" },
  { id: "whatsapp", url: "https://web.whatsapp.com" },
  { id: "gmail", url: "https://mail.google.com" },
];

export const QUICK_LOGIN_SERVICES_BOTTOM: ReadonlyArray<QuickLoginService> = [
  { id: "x", url: "https://x.com/i/flow/login" },
  { id: "instagram", url: "https://www.instagram.com/accounts/login/" },
];

function ServiceBrandIcon({ id }: { readonly id: QuickLoginService["id"] }) {
  switch (id) {
    case "linkedin":
      return (
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <rect width="24" height="24" rx="5" fill="#0A66C2" />
          <path
            fill="#FFFFFF"
            d="M7.5 9.8H4.9V18.5H7.5V9.8ZM6.2 5.6C5.3 5.6 4.7 6.2 4.7 7C4.7 7.8 5.3 8.4 6.2 8.4C7.1 8.4 7.7 7.8 7.7 7C7.7 6.2 7.1 5.6 6.2 5.6ZM19.3 13.4C19.3 10.6 17.8 9.4 15.8 9.4C14.2 9.4 13.4 10.3 13 10.9V9.8H10.5C10.5 10.5 10.5 18.5 10.5 18.5H13.1V13.6C13.1 13.3 13.1 13.1 13.2 12.9C13.4 12.3 14 11.7 14.9 11.7C16.1 11.7 16.7 12.6 16.7 13.9V18.5H19.3V13.4Z"
          />
        </svg>
      );
    case "whatsapp":
      return (
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <path
            fill="#25D366"
            d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91C2.13 13.66 2.59 15.36 3.45 16.86L2.05 22L7.3 20.62C8.75 21.41 10.38 21.83 12.04 21.83C17.5 21.83 21.95 17.38 21.95 11.92C21.95 9.27 20.92 6.78 19.05 4.91C17.18 3.03 14.69 2 12.04 2ZM12.05 20.15C10.57 20.15 9.11 19.75 7.84 19L7.54 18.82L4.42 19.64L5.25 16.6L5.05 16.29C4.22 14.97 3.79 13.46 3.79 11.91C3.79 7.37 7.49 3.67 12.04 3.67C14.24 3.67 16.31 4.53 17.87 6.09C19.42 7.65 20.28 9.72 20.28 11.92C20.28 16.46 16.58 20.15 12.05 20.15ZM16.56 13.99C16.31 13.87 15.1 13.27 14.87 13.19C14.65 13.1 14.48 13.06 14.32 13.31C14.15 13.56 13.68 14.11 13.54 14.28C13.39 14.45 13.25 14.47 13 14.34C12.76 14.22 11.96 13.96 11.02 13.12C10.29 12.47 9.79 11.66 9.65 11.42C9.51 11.17 9.64 11.04 9.76 10.92C9.87 10.81 10.01 10.63 10.13 10.48C10.26 10.34 10.3 10.23 10.38 10.07C10.46 9.9 10.42 9.76 10.36 9.64C10.3 9.51 9.8 8.3 9.6 7.8C9.4 7.32 9.19 7.38 9.04 7.38H8.57C8.4 7.38 8.13 7.44 7.91 7.69C7.68 7.94 7.04 8.54 7.04 9.76C7.04 10.98 7.93 12.16 8.05 12.32C8.18 12.49 9.8 14.99 12.29 16.06C12.88 16.32 13.34 16.47 13.7 16.59C14.3 16.78 14.84 16.75 15.27 16.69C15.75 16.62 16.75 16.09 16.96 15.51C17.16 14.93 17.16 14.44 17.1 14.34C17.04 14.23 16.81 14.12 16.56 13.99Z"
          />
        </svg>
      );
    case "gmail":
      return (
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <path fill="#4285F4" d="M3 7.5V17.5C3 18.3 3.7 19 4.5 19H6.8V11.3L3 8.4V7.5Z" />
          <path fill="#34A853" d="M17.2 19H19.5C20.3 19 21 18.3 21 17.5V7.5V8.4L17.2 11.3V19Z" />
          <path fill="#FBBC05" d="M17.2 6.8V11.3L21 8.4V7C21 5.4 19.2 4.5 17.9 5.5L17.2 6.8Z" />
          <path fill="#EA4335" d="M6.8 11.3V6.8L12 10.7L17.2 6.8V11.3L12 15.2L6.8 11.3Z" />
          <path fill="#C5221F" d="M3 7V8.4L6.8 11.3V6.8L6.1 5.5C4.8 4.5 3 5.4 3 7Z" />
        </svg>
      );
    case "x":
      return (
        <svg
          viewBox="0 0 24 24"
          className="size-4.5 fill-current text-sidebar-foreground"
          aria-hidden="true"
        >
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      );
    case "instagram":
      return (
        <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true">
          <defs>
            <linearGradient id="ig-brand-grad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FEDA75" />
              <stop offset="25%" stopColor="#FA7E1E" />
              <stop offset="50%" stopColor="#D62976" />
              <stop offset="75%" stopColor="#962FBF" />
              <stop offset="100%" stopColor="#4F5BD5" />
            </linearGradient>
          </defs>
          <rect width="24" height="24" rx="6" fill="url(#ig-brand-grad)" />
          <rect
            x="5.5"
            y="5.5"
            width="13"
            height="13"
            rx="3.7"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="1.75"
          />
          <circle cx="12" cy="12" r="3.1" fill="none" stroke="#FFFFFF" strokeWidth="1.75" />
          <circle cx="15.8" cy="8.2" r="1" fill="#FFFFFF" />
        </svg>
      );
  }
}

export function ServiceLoginTiles() {
  const gt = useGT();
  const mainPanelMode = useBotStore((s) => s.mainPanelMode);
  const serviceLogin = useBotStore((s) => s.serviceLogin);
  const serviceLoginBusyId = useBotStore((s) => s.serviceLoginBusyId);
  const openServiceLogin = useBotStore((s) => s.openServiceLogin);
  const openGmailView = useBotStore((s) => s.openGmailView);

  const labelFor = (id: QuickLoginService["id"]): string => {
    switch (id) {
      case "linkedin":
        return gt`LinkedIn`;
      case "whatsapp":
        return gt`WhatsApp`;
      case "gmail":
        return gt`Gmail`;
      case "x":
        return gt`X`;
      case "instagram":
        return gt`Instagram`;
    }
  };

  const renderTile = (service: QuickLoginService) => {
    const serviceLabel = labelFor(service.id);
    const isGmail = service.id === "gmail";
    const active = isGmail
      ? mainPanelMode === "gmail"
      : mainPanelMode === "auth" && serviceLogin?.id === service.id;
    const busy = !isGmail && serviceLoginBusyId === service.id;
    return (
      <Tooltip key={service.id}>
        <TooltipTrigger
          render={
            <button
              type="button"
              data-active={active ? "true" : "false"}
              disabled={busy}
              aria-label={isGmail ? gt`Connect Gmail accounts` : gt`Sign in to ${serviceLabel}`}
              onClick={() => {
                if (isGmail) {
                  openGmailView();
                } else {
                  void openServiceLogin({
                    id: service.id,
                    label: serviceLabel,
                    url: service.url,
                  });
                }
              }}
              className="buabot-service-tile flex h-10 cursor-pointer items-center justify-center rounded-xl disabled:opacity-60"
            />
          }
        >
          <ServiceBrandIcon id={service.id} />
        </TooltipTrigger>
        <TooltipPopup side="bottom">
          {isGmail
            ? gt`Connect Gmail accounts via App Password`
            : gt`Sign in to ${serviceLabel} (shared across all spaces)`}
        </TooltipPopup>
      </Tooltip>
    );
  };

  return (
    <div className="flex flex-col gap-1.5 px-2.5 pb-2.5">
      <div className="grid grid-cols-3 gap-1.5">{QUICK_LOGIN_SERVICES_TOP.map(renderTile)}</div>
      <div className="grid grid-cols-2 gap-1.5">{QUICK_LOGIN_SERVICES_BOTTOM.map(renderTile)}</div>
    </div>
  );
}
