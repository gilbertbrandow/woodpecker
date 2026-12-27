import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "sonner";
import * as Sentry from "@sentry/react";
import { registerNavigate } from "./lib/navigation";
import { ThemeProvider } from "./context/theme";
import { AuthProvider } from "./context/auth";
import { TooltipProvider } from "./components/ui/tooltip";
import { App } from "./App";
import { router } from "./router";
import { initSentry } from "./lib/sentry";
import { registerChunkErrorReload } from "./lib/chunkReload";
import { startVersionCheck } from "./lib/versionCheck";
import "./index.css";

initSentry(router);
registerChunkErrorReload();
startVersionCheck(router);

registerNavigate((opts) => router.navigate(opts));

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element not found");

createRoot(rootElement).render(
  <StrictMode>
    <Sentry.ErrorBoundary>
      <ThemeProvider>
        <TooltipProvider>
          <AuthProvider>
            <App />
          </AuthProvider>
          <Toaster
            position="bottom-center"
            toastOptions={{
              style: {
                fontSize: "0.95rem",
                padding: "14px 18px",
                boxShadow: "var(--toast-shadow)",
              },
            }}
          />
        </TooltipProvider>
      </ThemeProvider>
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
