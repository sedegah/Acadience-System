import { useEffect, useState } from "react";
import { startRegistration } from "@simplewebauthn/browser";
import { api } from "../lib/api";
import { getDeviceInfo } from "../lib/device";
import { Button, useToast } from "./ui";
import { formatDate } from "../lib/utils";

interface PasskeyItem {
  id: string;
  deviceName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
}

export function PasskeyManager({ compact = false }: { compact?: boolean }) {
  const { push } = useToast();
  const [passkeys, setPasskeys] = useState<PasskeyItem[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const load = () => {
    api<{ passkeys: PasskeyItem[] }>("/auth/passkeys")
      .then((data) => setPasskeys(data.passkeys || []))
      .catch(() => setPasskeys([]));
  };

  useEffect(load, []);

  const addPasskey = async () => {
    if (typeof window === "undefined" || !("PublicKeyCredential" in window)) {
      push({ title: "Not supported", message: "This browser does not support passkeys.", tone: "error" });
      return;
    }
    setBusy(true);
    try {
      const { challengeId, options } = await api<{ challengeId: string; options: any }>(
        "/auth/passkey/register/options",
        { method: "POST", retry: false },
      );
      const attestation = await startRegistration({ optionsJSON: options });
      const deviceName = getDeviceInfo().label || "This device";
      await api("/auth/passkey/register/verify", {
        method: "POST",
        body: { challengeId, response: attestation, deviceName },
        retry: false,
      });
      push({
        title: "Passkey added",
        message: "You can now sign in with Face ID, Touch ID, or device biometrics.",
        tone: "success",
      });
      load();
    } catch (err) {
      const msg = (err as Error)?.message || "Could not add passkey.";
      if (!/not allowed|cancel|abort/i.test(msg)) {
        push({ title: "Passkey setup failed", message: msg, tone: "error" });
      }
    } finally {
      setBusy(false);
    }
  };

  const removePasskey = async (id: string) => {
    setRemovingId(id);
    try {
      await api(`/auth/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" });
      push({ title: "Passkey removed", message: "This device passkey can no longer sign in.", tone: "info" });
      load();
    } catch (err) {
      push({ title: "Could not remove passkey", message: (err as Error).message, tone: "error" });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className={compact ? "phone-card" : "card"}>
      <div className={compact ? "inline--between" : "card__head"} style={compact ? { marginBottom: 10, gap: 10 } : undefined}>
        <div>
          <div className={compact ? "eyebrow" : "card__title"}>Passkeys</div>
          <div className={compact ? "tiny muted" : "card__sub"}>
            Sign in with Face ID, Touch ID, or device fingerprint
          </div>
        </div>
        <Button size="small" variant="primary" loading={busy} onClick={addPasskey}>
          Add passkey
        </Button>
      </div>
      <div className={compact ? "stack--sm" : "card__body stack--sm"}>
        {!passkeys ? (
          <div className="tiny muted">Loading passkeys...</div>
        ) : passkeys.length ? (
          passkeys.map((pk) => (
            <div
              key={pk.id}
              className="inline--between"
              style={{
                padding: "9px 11px",
                borderRadius: 9,
                border: "1px solid var(--line-faint)",
                gap: 10,
              }}
            >
              <div>
                <b style={{ fontSize: 12.5, display: "block" }}>{pk.deviceName || "Passkey device"}</b>
                <span className="tiny muted">
                  Added {formatDate(pk.createdAt)}
                  {pk.lastUsedAt ? ` · Last used ${formatDate(pk.lastUsedAt)}` : ""}
                </span>
              </div>
              <Button
                size="small"
                variant="ghost"
                loading={removingId === pk.id}
                onClick={() => removePasskey(pk.id)}
              >
                Remove
              </Button>
            </div>
          ))
        ) : (
          <div className="tiny muted">
            No passkeys registered yet. Add one on this device for instant, passwordless sign-in.
          </div>
        )}
      </div>
    </div>
  );
}
