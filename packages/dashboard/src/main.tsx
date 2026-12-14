import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "@/App";
import { captureSessionTokenFromUrl } from "@/lib/api";
import "@/styles.css";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Missing #root element");

captureSessionTokenFromUrl();
createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
