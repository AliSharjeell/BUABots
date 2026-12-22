import { useEffect, useState } from "react";
import { T, useGT } from "gt-react";
import {
  CheckIcon,
  CopyIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
  MailIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";

import { useBotStore } from "./botStore";
import { buabotApi } from "./types";

interface ConnectedGmail {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly authType: "oauth" | "app_password";
  readonly dailyLimit: number;
  readonly sentToday: number;
  readonly remainingToday: number;
  readonly status: string;
}

export function GmailConnectModal() {
  const gt = useGT();
  const open = useBotStore((s) => s.gmailModalOpen);
  const setOpen = useBotStore((s) => s.setGmailModalOpen);

  const [accounts, setAccounts] = useState<ReadonlyArray<ConnectedGmail>>([]);
  const [hasGoogleOAuth, setHasGoogleOAuth] = useState(false);
  const [redirectUri, setRedirectUri] = useState("");
  const [mode, setMode] = useState<"oauth" | "app_password">("oauth");
  const [showOAuthSetup, setShowOAuthSetup] = useState(false);
  const [clientId, setClientId] = useState("");
  const [clientSecret, setClientSecret] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const [dailyLimit, setDailyLimit] = useState("20");
  const [busy, setBusy] = useState(false);
  const [copiedUri, setCopiedUri] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshAccounts = async () => {
    try {
      const data = await buabotApi.listGmailAccounts();
      setAccounts(data.accounts);
      setHasGoogleOAuth(data.hasGoogleOAuth);
      setRedirectUri(data.redirectUri);
      if (data.clientId) setClientId((prev) => prev || data.clientId);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- loads connected Gmail accounts and refreshes while the connect dialog is open
  useEffect(() => {
    if (!open) return;
    let active = true;
    const pull = () => {
      void buabotApi
        .listGmailAccounts()
        .then((data) => {
          if (!active) return;
          setAccounts(data.accounts);
          setHasGoogleOAuth(data.hasGoogleOAuth);
          setRedirectUri(data.redirectUri);
          if (data.clientId) setClientId((prev) => prev || data.clientId);
        })
        .catch((err) => {
          if (!active) return;
          setError(err instanceof Error ? err.message : String(err));
        });
    };
    pull();
    const timer = window.setInterval(() => {
      if (!document.hidden) pull();
    }, 3500);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [open]);

  if (!open) return null;

  const handleConnectWithGoogle = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { url } = await buabotApi.startGmailOAuth();
      window.open(url, "_blank", "noopener,noreferrer");
      setNotice(
        gt`Finish signing in with Google in your browser. Your account will appear here automatically.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setShowOAuthSetup(true);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOAuthConfig = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await buabotApi.saveGmailOAuthConfig({ clientId, clientSecret });
      setClientSecret("");
      setShowOAuthSetup(false);
      await refreshAccounts();
      setNotice(gt`Google OAuth saved. Click Connect with Google to link your Gmail.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddAppPassword = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await buabotApi.addGmailAppPassword({
        email,
        appPassword,
        ...(displayName.trim() ? { displayName: displayName.trim() } : {}),
        dailyLimit: Number(dailyLimit) || 20,
      });
      setEmail("");
      setAppPassword("");
      await refreshAccounts();
      setNotice(gt`Gmail account connected and ready to send through chat.`);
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={gt`Connect Gmail`}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-border bg-card text-foreground shadow-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <MailIcon className="size-4 text-primary" />
            <h2 className="text-sm font-semibold">
              <T>Connect Gmail Accounts</T>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label={gt`Close`}
            className="flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <XIcon className="size-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto p-5 text-xs">
          <p className="text-muted-foreground">
            <T>
              Link one or more Gmail accounts once. Every bot can send outreach, verify emails, and
              find leads directly through chat with automatic inbox rotation.
            </T>
          </p>

          {accounts.length > 0 ? (
            <div className="space-y-1.5">
              <span className="text-2xs font-medium text-muted-foreground">
                {gt`Connected Mailboxes (${accounts.length})`}
              </span>
              <div className="space-y-1.5">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background/60 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-foreground">{acc.email}</div>
                      <div className="text-2xs text-muted-foreground">
                        {acc.authType === "oauth" ? gt`Google OAuth` : gt`App Password`}
                        {" · "}
                        {gt`${acc.sentToday}/${acc.dailyLimit} sent today`}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemove(acc.email)}
                      aria-label={gt`Remove ${acc.email}`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-destructive/15 hover:text-destructive"
                    >
                      <Trash2Icon className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-1 border-b border-border pb-2">
            <button
              type="button"
              onClick={() => setMode("oauth")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === "oauth"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <T>1-Click Google Link</T>
            </button>
            <button
              type="button"
              onClick={() => setMode("app_password")}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                mode === "app_password"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <T>App Password</T>
            </button>
          </div>

          {mode === "oauth" ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConnectWithGoogle()}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <ExternalLinkIcon className="size-3.5" />
                <T>Connect Gmail with Google</T>
              </button>

              {redirectUri ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-2xs text-muted-foreground">
                  <span className="truncate font-mono">{redirectUri}</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(redirectUri).then(() => {
                        setCopiedUri(true);
                        window.setTimeout(() => setCopiedUri(false), 1500);
                      });
                    }}
                    className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
                  >
                    {copiedUri ? (
                      <CheckIcon className="size-3 text-success" />
                    ) : (
                      <CopyIcon className="size-3" />
                    )}
                    {copiedUri ? gt`Copied` : gt`Copy URI`}
                  </button>
                </div>
              ) : null}

              <button
                type="button"
                onClick={() => setShowOAuthSetup((v) => !v)}
                className="text-2xs text-muted-foreground underline hover:text-foreground"
              >
                {hasGoogleOAuth
                  ? gt`Update Google OAuth Client ID / Secret`
                  : gt`Configure Google OAuth Client ID / Secret`}
              </button>

              {showOAuthSetup ? (
                <form
                  onSubmit={handleSaveOAuthConfig}
                  className="space-y-2.5 rounded-xl border border-border bg-background/50 p-3"
                >
                  <input
                    type="text"
                    required
                    value={clientId}
                    onChange={(e) => setClientId(e.target.value)}
                    placeholder={gt`Google OAuth Client ID`}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                  />
                  <input
                    type="password"
                    required
                    value={clientSecret}
                    onChange={(e) => setClientSecret(e.target.value)}
                    placeholder={gt`Google OAuth Client Secret`}
                    className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg border border-border bg-muted px-3 py-1.5 text-xs font-medium hover:bg-muted/80"
                  >
                    <T>Save OAuth Credentials</T>
                  </button>
                </form>
              ) : null}
            </div>
          ) : (
            <form onSubmit={handleAddAppPassword} className="space-y-2.5">
              <div className="flex items-center justify-between text-2xs text-muted-foreground">
                <span>
                  <T>Generate a 16-character Google App Password:</T>
                </span>
                <a
                  href="https://myaccount.google.com/apppasswords"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                >
                  <KeyRoundIcon className="size-3" />
                  <T>Open App Passwords</T>
                </a>
              </div>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@gmail.com"
                className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
              />
              <input
                type="password"
                required
                value={appPassword}
                onChange={(e) => setAppPassword(e.target.value)}
                placeholder={gt`16-character Google App Password`}
                className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder={gt`Sender name (optional)`}
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                />
                <input
                  type="number"
                  min={1}
                  max={200}
                  value={dailyLimit}
                  onChange={(e) => setDailyLimit(e.target.value)}
                  placeholder={gt`Daily cap`}
                  className="w-full rounded-lg border border-input bg-background px-3 py-1.5 text-xs outline-none focus:border-primary"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full cursor-pointer rounded-xl bg-primary px-4 py-2 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
              >
                <T>Add Gmail Account</T>
              </button>
            </form>
          )}

          {notice ? <p className="text-2xs text-success">{notice}</p> : null}
          {error ? <p className="text-2xs text-destructive">{error}</p> : null}
        </div>
      </div>
    </div>
  );
}
