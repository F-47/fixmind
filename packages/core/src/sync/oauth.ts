import { exec } from "node:child_process";
import http from "node:http";

const OAUTH_TIMEOUT_MS = 5 * 60 * 1000;
const ACCOUNT_URL = process.env.FIXMIND_ACCOUNT_URL ?? "https://www.fixmind.dev/account";

export function openInBrowser(url: string): void {
  const command =
    process.platform === "win32"
      ? `start "" "${url}"`
      : process.platform === "darwin"
        ? `open "${url}"`
        : `xdg-open "${url}"`;
  exec(command, () => {
    // Best-effort: if this fails, the printed URL below is the fallback.
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function oauthCallbackPage(options: {
  ok: boolean;
  message: string;
  redirectUrl?: string;
  redirectLabel?: string;
}): string {
  const tint = options.ok ? "124,92,255" : "255,92,114";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Fixmind</title>
<style>
  :root { color-scheme: dark; }
  body {
    margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
    position: relative; overflow: hidden;
    background-color: #08090d; color: #e9ecf4;
    font-family: "Inter", -apple-system, BlinkMacSystemFont, sans-serif;
  }
  body::before {
    content: ""; position: absolute; inset: 0; pointer-events: none;
    background-image:
      linear-gradient(to right, rgba(35,40,56,0.6) 1px, transparent 1px),
      linear-gradient(to bottom, rgba(35,40,56,0.6) 1px, transparent 1px);
    background-size: 48px 48px;
    mask-image: radial-gradient(circle at 50% 35%, black, transparent 75%);
  }
  body::after {
    content: ""; position: absolute; left: 50%; top: 0; width: 760px; height: 420px;
    transform: translateX(-50%); pointer-events: none; border-radius: 9999px;
    background: rgba(${tint},0.15); filter: blur(130px);
  }
  .card {
    position: relative; z-index: 1; text-align: center; padding: 2.5rem 3rem; border-radius: 16px;
    border: 1px solid #232838; background: rgba(17,20,27,0.92);
  }
  .icon {
    width: 48px; height: 48px; margin: 0 auto 1.25rem; border-radius: 50%;
    display: flex; align-items: center; justify-content: center; font-size: 22px;
    background: rgba(${tint},0.15);
    color: ${options.ok ? "#7c5cff" : "#ff5c72"};
  }
  h1 {
    font-family: "Space Grotesk", "Inter", sans-serif; font-size: 1.25rem; font-weight: 600;
    margin: 0 0 0.5rem;
  }
  p { margin: 0; color: #828a9c; font-size: 0.95rem; line-height: 1.5; }
  .redirect {
    display: inline-block; margin-top: 1.5rem; padding: 0.6rem 1.5rem; border-radius: 8px;
    background: #7c5cff; color: #08090d; font-weight: 600; font-size: 0.9rem;
    text-decoration: none;
  }
  .brand {
    margin-top: 2rem; font-size: 0.75rem; letter-spacing: 0.1em; text-transform: uppercase;
    color: #4b3aae;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="icon">${options.ok ? "&#10003;" : "&#33;"}</div>
    <h1>${options.ok ? "Sign-in complete" : "Sign in failed"}</h1>
    <p>${escapeHtml(options.message)}</p>
    ${options.redirectUrl ? `<a class="redirect" href="${escapeHtml(options.redirectUrl)}">${escapeHtml(options.redirectLabel ?? "Try again")}</a>` : ""}
    <div class="brand">Fixmind</div>
  </div>
</body>
</html>`;
}

export function createOAuthFlow(
  port: number,
  authUrl: string,
): {
  codePromise: Promise<string>;
} {
  let server: http.Server;
  let timeout: NodeJS.Timeout;
  const closeServer = () => {
    clearTimeout(timeout);
    server.close();
  };
  const codePromise = new Promise<string>((resolve, reject) => {
    server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
      const code = url.searchParams.get("code");
      const errorDescription =
        url.searchParams.get("error_description") ?? url.searchParams.get("error");

      if (errorDescription) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(
          oauthCallbackPage({
            ok: false,
            message: `${errorDescription}. You can close this window and return to the terminal.`,
            redirectUrl: authUrl,
            redirectLabel: "Try again",
          }),
        );
        closeServer();
        reject(new Error(`GitHub sign in failed: ${errorDescription}`));
        return;
      }

      if (code) {
        res.writeHead(200, { "Content-Type": "text/html" });
        res.end(
          oauthCallbackPage({
            ok: true,
            message:
              "GitHub sign-in is complete. Return to the terminal to enter your sync passphrase.",
            redirectUrl: ACCOUNT_URL,
            redirectLabel: "Open website account",
          }),
        );
        closeServer();
        resolve(code);
        return;
      }

      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("No authorization code received from Supabase.");
      closeServer();
      reject(new Error("No authorization code received from Supabase."));
    });

    timeout = setTimeout(() => {
      closeServer();
      reject(new Error("Timed out waiting for GitHub sign in."));
    }, OAUTH_TIMEOUT_MS);
    timeout.unref();

    server.on("error", (error) => {
      clearTimeout(timeout);
      reject(error);
    });

    server.listen(port, "127.0.0.1");
    server.unref();
  });
  return { codePromise };
}
