"use client";
import { useEffect, useRef, useState } from "react";
import { useClerk, useUser } from "@clerk/nextjs";
import { GoogleMark } from "../WorkspaceSheets";

export default function MobileAuthClient({
  inviteCode,
}: {
  inviteCode?: string;
}) {
  const { isLoaded, isSignedIn, user } = useUser();
  const clerk = useClerk();
  const [status, setStatus] = useState<
    "ready" | "syncing" | "done" | "error"
  >("ready");
  const [deepLink, setDeepLink] = useState("");
  const started = useRef(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user || started.current) return;
    started.current = true;
    setStatus("syncing");

    void fetch("/api/auth/clerk-sync", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Daybreak-Client": "android",
      },
      body: JSON.stringify({ inviteCode: inviteCode || undefined }),
    })
      .then(async (r) => {
        const data = (await r.json()) as {
          sessionToken?: string;
          error?: string;
        };
        if (!r.ok || !data.sessionToken) throw Error(data.error || "failed");
        const url = `hishab://auth-callback?token=${encodeURIComponent(data.sessionToken)}`;
        setDeepLink(url);
        setStatus("done");
        window.location.href = url;
      })
      .catch(() => {
        started.current = false;
        setStatus("error");
      });
  }, [isLoaded, isSignedIn, user, inviteCode]);

  return (
    <main className="phone a center" style={{ minHeight: "100dvh", padding: 24 }}>
      <div className="loading" style={{ maxWidth: 360, width: "100%" }}>
        <img src="/icon.png" width="62" height="62" alt="" />
        <h2>Hishab</h2>
        {status === "syncing" && (
          <p role="status">Connecting your Google account to the Hishab app…</p>
        )}
        {status === "done" && (
          <>
            <p>Signed in! Returning you to the Hishab app…</p>
            <a
              className="primary center"
              href={deepLink}
              style={{ textDecoration: "none", display: "flex" }}
            >
              Open Hishab app
            </a>
          </>
        )}
        {status === "error" && (
          <>
            <p className="danger">Couldn’t finish sign-in. Please try again.</p>
            <button
              type="button"
              className="primary"
              onClick={() => {
                started.current = false;
                setStatus("ready");
              }}
            >
              Try again
            </button>
          </>
        )}
        {status === "ready" && (
          <>
            <p>Sign in with Google to sync your Hishab Android app with your family.</p>
            <button
              type="button"
              className="ws-google"
              style={{ width: "100%" }}
              onClick={() => clerk.openSignIn()}
            >
              <GoogleMark />
              <span>Continue with Google</span>
            </button>
          </>
        )}
      </div>
    </main>
  );
}
