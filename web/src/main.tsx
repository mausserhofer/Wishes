import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { initFirebase } from "./firebase";
import "./styles.css";

const root = createRoot(document.getElementById("root")!);

initFirebase()
  .then(async () => {
    const { App } = await import("./App");
    root.render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  })
  .catch((err: unknown) => {
    console.error(err);
    root.render(
      <main className="center-screen">
        <div className="card">
          <h1>Ups 🎄</h1>
          <p>Die App konnte nicht starten. Bitte später nochmal versuchen.</p>
          <p className="muted small">{err instanceof Error ? err.message : String(err)}</p>
        </div>
      </main>,
    );
  });
