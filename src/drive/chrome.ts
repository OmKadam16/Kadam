// D-53: a hidden Chrome driven over the DevTools protocol with Node's own
// WebSocket, so `kadam drive` needs no package beyond Kadam itself.

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const CANDIDATES: readonly string[] = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

/** The Chrome to drive: KADAM_CHROME, or the first one installed. */
export function findChrome(): string | null {
  const chosen = process.env.KADAM_CHROME;
  if (chosen !== undefined && chosen !== "") return existsSync(chosen) ? chosen : null;
  return CANDIDATES.find((path) => existsSync(path)) ?? null;
}

type Listener = (params: Record<string, unknown>) => void;

/** One page target over the DevTools protocol. */
export class ChromePage {
  readonly #socket: WebSocket;
  #next = 0;
  readonly #waiting = new Map<number, { resolve: (value: Record<string, unknown>) => void; reject: (error: Error) => void }>();
  readonly #listeners = new Map<string, Set<Listener>>();

  private constructor(socket: WebSocket) {
    this.#socket = socket;
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as { id?: number; result?: Record<string, unknown>; error?: { message: string }; method?: string; params?: Record<string, unknown> };
      if (message.id !== undefined) {
        const waiting = this.#waiting.get(message.id);
        this.#waiting.delete(message.id);
        if (message.error !== undefined) waiting?.reject(new Error(message.error.message));
        else waiting?.resolve(message.result ?? {});
      } else if (message.method !== undefined) {
        for (const listener of this.#listeners.get(message.method) ?? []) listener(message.params ?? {});
      }
    });
  }

  static async connect(url: string): Promise<ChromePage> {
    const socket = new WebSocket(url);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("could not connect to Chrome")), { once: true });
    });
    return new ChromePage(socket);
  }

  send(method: string, params: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
    const id = ++this.#next;
    this.#socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.#waiting.set(id, { resolve, reject }));
  }

  /** Calls `listener` for every event `method`. */
  on(method: string, listener: (params: Record<string, unknown>) => void): void {
    const listeners = this.#listeners.get(method) ?? new Set<Listener>();
    this.#listeners.set(method, listeners);
    listeners.add(listener);
  }

  once(method: string, timeout = 5000): Promise<Record<string, unknown> | null> {
    return new Promise((resolve) => {
      const listeners = this.#listeners.get(method) ?? new Set<Listener>();
      this.#listeners.set(method, listeners);
      const timer = setTimeout(() => {
        listeners.delete(listener);
        resolve(null);
      }, timeout);
      const listener: Listener = (params) => {
        clearTimeout(timer);
        listeners.delete(listener);
        resolve(params);
      };
      listeners.add(listener);
    });
  }

  /** Runs `expression` in the page and returns its JSON value. */
  async evaluate<T>(expression: string): Promise<T> {
    const result = await this.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    const thrown = result.exceptionDetails as { exception?: { description?: string }; text?: string } | undefined;
    if (thrown !== undefined) throw new Error(thrown.exception?.description ?? thrown.text ?? "the page threw");
    return (result.result as { value: T }).value;
  }

  close(): void {
    this.#socket.close();
  }
}

/** A hidden Chrome with a throwaway profile. */
export class HiddenChrome {
  readonly #process: ChildProcess;
  readonly #profile: string;
  readonly port: number;

  private constructor(child: ChildProcess, profile: string, port: number) {
    this.#process = child;
    this.#profile = profile;
    this.port = port;
  }

  static async launch(path: string): Promise<HiddenChrome> {
    const profile = mkdtempSync(join(tmpdir(), "kadam-drive-"));
    const child = spawn(path, [
      "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
      "--no-default-browser-check", "--disable-extensions", "--disable-background-networking", "--hide-scrollbars", "about:blank",
    ], { stdio: ["ignore", "ignore", "pipe"] });
    const port = await new Promise<number>((resolve, reject) => {
      let output = "";
      const timer = setTimeout(() => reject(new Error("Chrome did not start within 15 seconds")), 15000);
      child.stderr!.on("data", (chunk: Buffer) => {
        output += chunk.toString();
        const match = /DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//.exec(output);
        if (match !== null) {
          clearTimeout(timer);
          resolve(Number(match[1]));
        }
      });
      child.on("exit", () => {
        clearTimeout(timer);
        reject(new Error(`Chrome exited before it started: ${output.trim().split("\n").at(-1) ?? ""}`));
      });
    });
    return new HiddenChrome(child, profile, port);
  }

  /** The first page tab. */
  async page(): Promise<ChromePage> {
    const targets = (await (await fetch(`http://127.0.0.1:${this.port}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
    const target = targets.find((candidate) => candidate.type === "page");
    if (target === undefined) throw new Error("Chrome has no page");
    return ChromePage.connect(target.webSocketDebuggerUrl);
  }

  close(): void {
    this.#process.kill();
    try {
      rmSync(this.#profile, { recursive: true, force: true });
    } catch {
      // The profile is in the temporary folder; the system clears it.
    }
  }
}
