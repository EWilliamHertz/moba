import { Component, StrictMode, type ErrorInfo, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import "./styles-095.css";

/**
 * A crash in the HUD or in a restored match used to leave a black page with no
 * explanation. This keeps the error on screen and offers a way out: reload, or
 * drop the saved match and start the client clean.
 */
class AppErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("Glimmerfall crashed while rendering", error, info);
  }

  private clearMatch = (): void => {
    try {
      localStorage.removeItem("glimmerfall.match.v1");
    } catch {
      // Storage may be blocked; the reload still gets a fresh start.
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div
        role="alert"
        style={{
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          padding: "24px",
          background: "#070a0f",
          color: "#e7eef6",
          fontFamily: "system-ui, sans-serif",
        }}
      >
        <div
          style={{
            width: "min(560px, 100%)",
            padding: "24px",
            border: "1px solid rgba(248,113,113,0.45)",
            borderRadius: "14px",
            background: "rgba(24,12,14,0.92)",
          }}
        >
          <p
            style={{
              margin: 0,
              fontSize: "0.68rem",
              letterSpacing: "0.18em",
              textTransform: "uppercase",
              color: "#fca5a5",
            }}
          >
            The crossing broke
          </p>
          <h1 style={{ margin: "6px 0 10px", fontSize: "1.4rem" }}>Glimmerfall hit an error</h1>
          <p style={{ margin: "0 0 14px", fontSize: "0.8rem", color: "#a9bacb", lineHeight: 1.5 }}>
            The client could not draw the last frame. If this started after a refresh, the saved
            match may be from an older build; clearing it starts clean without touching your
            account.
          </p>
          <pre
            style={{
              margin: "0 0 16px",
              padding: "10px",
              overflowX: "auto",
              borderRadius: "8px",
              background: "rgba(0,0,0,0.45)",
              color: "#fecaca",
              fontSize: "0.72rem",
              whiteSpace: "pre-wrap",
            }}
          >
            {this.state.error.message || String(this.state.error)}
          </pre>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
            <button
              onClick={this.clearMatch}
              style={{
                padding: "9px 14px",
                border: "1px solid rgba(242,169,0,0.6)",
                borderRadius: "8px",
                background: "rgba(60,42,0,0.5)",
                color: "#ffd98a",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Clear saved match and reload
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{
                padding: "9px 14px",
                border: "1px solid rgba(255,255,255,0.18)",
                borderRadius: "8px",
                background: "transparent",
                color: "#cbd8e6",
                cursor: "pointer",
              }}
            >
              Reload
            </button>
          </div>
        </div>
      </div>
    );
  }
}

/**
 * The PWA shell: install it once from the browser and it opens offline. Only
 * the production build registers, so `npm run dev` never serves a stale cache.
 */
if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch((error: unknown) => {
      console.warn("Service worker registration failed", error);
    });
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
