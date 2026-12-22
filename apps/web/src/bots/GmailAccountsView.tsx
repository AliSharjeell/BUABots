import { useEffect, useState } from "react";
import { T, useGT } from "gt-react";
import { ArrowLeftIcon, KeyRoundIcon, MailIcon, Trash2Icon } from "lucide-react";

import { isElectron } from "../env";
import { cn, isMacPlatform } from "../lib/utils";
import { SidebarInset, SidebarTrigger } from "../components/ui/sidebar";
import { useBotStore } from "./botStore";
import { buabotApi } from "./types";

interface ConnectedGmail {
  readonly id: string;
  readonly email: string;
  readonly sentToday: number;
}

export function GmailAccountsView() {
  const gt = useGT();
  const returnToBotWorkspace = useBotStore((s) => s.returnToBotWorkspace);

  const [accounts, setAccounts] = useState<ReadonlyArray<ConnectedGmail>>([]);
  const [email, setEmail] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reserveWindowsControlsInset =
    isElectron && typeof navigator !== "undefined" && !isMacPlatform(navigator.platform);

  const refreshAccounts = async () => {
    try {
      const data = await buabotApi.listGmailAccounts();
      setAccounts(data.accounts);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- fetches connected Gmail accounts on mount
  useEffect(() => {
    let active = true;
    void buabotApi
      .listGmailAccounts()
      .then((data) => {
        if (active) setAccounts(data.accounts);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await buabotApi.addGmailAppPassword({
        email: email.trim(),
        appPassword: appPassword.trim(),
      });
      setEmail("");
      setAppPassword("");
      await refreshAccounts();
      setNotice(gt`Gmail connected. Every space can now send emails from this inbox via chat.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (addr: string) => {
    setError(null);
    try {
      await buabotApi.removeGmailAccount(addr);
      await refreshAccounts();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <SidebarInset role="main" className="flex h-dvh min-h-0 flex-col overflow-hidden">
      <header
        className={cn(
          "flex h-[var(--workspace-topbar-height)] shrink-0 items-center justify-between gap-3 border-b border-border px-4",
          isElectron && "drag-region",
        )}
        style={
          reserveWindowsControlsInset
            ? { paddingInlineEnd: "max(var(--workspace-native-controls-inset), 152px)" }
            : undefined
        }
      >
        <div className="flex min-w-0 items-center gap-2.5 [-webkit-app-region:no-drag]">
          <div className="md:hidden">
            <SidebarTrigger aria-label={gt`Toggle sidebar`} />
          </div>
          <button
            type="button"
            onClick={returnToBotWorkspace}
            className="buabot-glass-pill flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-2xs font-medium text-foreground"
          >
            <ArrowLeftIcon className="size-3" />
            <T>Back</T>
          </button>
          <MailIcon className="size-4 text-primary" />
          <h1 className="truncate text-sm font-semibold text-foreground">
            <T>Gmail Accounts</T>
          </h1>
        </div>
      </header>

      <div className="scrollbar-gutter-both flex min-h-0 flex-1 justify-center overflow-y-auto px-6 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">
              <T>Connect Gmail with App Password</T>
            </h2>
            <p className="text-xs text-muted-foreground">
              <T>
                Add as many Gmail accounts as you like. Bots rotate across connected inboxes with no
                daily cap.
              </T>
            </p>
          </div>

          <a
            href="https://myaccount.google.com/apppasswords"
            target="_blank"
            rel="noreferrer"
            className="buabot-glass-pill flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium text-foreground"
          >
            <KeyRoundIcon className="size-3.5 text-primary" />
            <T>Open App Passwords</T>
          </a>

          <form onSubmit={handleSubmit} className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@gmail.com"
              aria-label={gt`Gmail address`}
              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-primary"
            />
            <input
              type="password"
              required
              value={appPassword}
              onChange={(e) => setAppPassword(e.target.value)}
              placeholder={gt`16-character Google App Password`}
              aria-label={gt`Google App Password`}
              className="w-full rounded-xl border border-input bg-background px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-primary"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full cursor-pointer rounded-xl bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
            >
              {busy ? <T>Connecting...</T> : <T>Add Gmail Account</T>}
            </button>
          </form>

          {notice ? <p className="text-xs text-success">{notice}</p> : null}
          {error ? <p className="text-xs text-destructive">{error}</p> : null}

          {accounts.length > 0 ? (
            <div className="space-y-2 pt-2">
              <h3 className="text-2xs font-medium text-muted-foreground">
                {gt`Connected Gmail Accounts (${accounts.length})`}
              </h3>
              <div className="space-y-2">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-card/60 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-foreground">
                        {acc.email}
                      </div>
                      <div className="text-2xs text-muted-foreground">
                        {gt`${acc.sentToday} sent today`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemove(acc.email)}
                      aria-label={gt`Remove ${acc.email}`}
                      className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </SidebarInset>
  );
}
