import { execFile } from "node:child_process";
import os from "node:os";

function browserCommand(url: string): { file: string; args: string[] } {
  // cmd's `start` would parse & and ^ in the URL as shell syntax; rundll32 takes it verbatim.
  if (process.platform === "win32")
    return { file: "rundll32.exe", args: ["url.dll,FileProtocolHandler", url] };
  if (process.platform === "darwin") return { file: "open", args: [url] };
  return { file: "xdg-open", args: [url] };
}

export function openInBrowser(url: string): void {
  const { protocol } = new URL(url);
  if (protocol !== "http:" && protocol !== "https:") {
    throw new Error(`Refusing to open a non-web URL: ${protocol}`);
  }
  const { file, args } = browserCommand(url);
  execFile(file, args, { cwd: os.homedir(), windowsHide: true }, () => undefined);
}
