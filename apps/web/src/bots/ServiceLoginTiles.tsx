import { useState } from "react";
import { useGT } from "gt-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";
import { useBotStore } from "./botStore";

export interface QuickLoginService {
  readonly id: "linkedin" | "whatsapp" | "gmail" | "x";
  readonly domain: string;
  readonly url: string;
  readonly iconUrl: string;
  readonly fallbackBg: string;
  readonly fallbackGlyph: string;
}

export const QUICK_LOGIN_SERVICES: ReadonlyArray<QuickLoginService> = [
  {
    id: "linkedin",
    domain: "linkedin.com",
    url: "https://www.linkedin.com/login",
    iconUrl: "https://www.google.com/s2/favicons?domain=linkedin.com&sz=64",
    fallbackBg: "#0a66c2",
    fallbackGlyph: "in",
  },
  {
    id: "whatsapp",
    domain: "whatsapp.com",
    url: "https://web.whatsapp.com",
    iconUrl: "https://www.google.com/s2/favicons?domain=whatsapp.com&sz=64",
    fallbackBg: "#25d366",
    fallbackGlyph: "W",
  },
  {
    id: "gmail",
    domain: "mail.google.com",
    url: "https://mail.google.com",
    iconUrl: "https://www.google.com/s2/favicons?domain=mail.google.com&sz=64",
    fallbackBg: "#ea4335",
    fallbackGlyph: "M",
  },
  {
    id: "x",
    domain: "x.com",
    url: "https://x.com/i/flow/login",
    iconUrl: "https://www.google.com/s2/favicons?domain=x.com&sz=64",
    fallbackBg: "#111111",
    fallbackGlyph: "X",
  },
];

export function ServiceLoginTiles() {
  const gt = useGT();
  const serviceLogin = useBotStore((s) => s.serviceLogin);
  const serviceLoginBusyId = useBotStore((s) => s.serviceLoginBusyId);
  const openServiceLogin = useBotStore((s) => s.openServiceLogin);
  const [failedIcons, setFailedIcons] = useState<Record<string, boolean>>({});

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
    }
  };

  return (
    <div className="px-2.5 pb-2.5">
      <div className="grid grid-cols-4 gap-1.5">
        {QUICK_LOGIN_SERVICES.map((service) => {
          const serviceLabel = labelFor(service.id);
          const active = serviceLogin?.id === service.id;
          const busy = serviceLoginBusyId === service.id;
          const useFallback = Boolean(failedIcons[service.id]);
          return (
            <Tooltip key={service.id}>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    data-active={active ? "true" : "false"}
                    disabled={busy}
                    aria-label={gt`Sign in to ${serviceLabel}`}
                    onClick={() =>
                      void openServiceLogin({
                        id: service.id,
                        label: serviceLabel,
                        url: service.url,
                      })
                    }
                    className="buabot-service-tile flex h-10 cursor-pointer items-center justify-center rounded-xl disabled:opacity-60"
                  />
                }
              >
                {useFallback ? (
                  <span
                    className="flex size-5 items-center justify-center rounded-md text-2xs font-bold text-white"
                    style={{ backgroundColor: service.fallbackBg }}
                  >
                    {service.fallbackGlyph}
                  </span>
                ) : (
                  <img
                    src={service.iconUrl}
                    alt={serviceLabel}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedIcons((prev) => ({
                        ...prev,
                        [service.id]: true,
                      }))
                    }
                    className="size-5 rounded-sm object-contain"
                  />
                )}
              </TooltipTrigger>
              <TooltipPopup side="bottom">
                {gt`Sign in to ${serviceLabel} (shared across all bots)`}
              </TooltipPopup>
            </Tooltip>
          );
        })}
      </div>
    </div>
  );
}
