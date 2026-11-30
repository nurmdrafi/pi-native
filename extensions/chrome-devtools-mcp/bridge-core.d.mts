// Type companion for bridge-core.mjs (index.ts imports it; tsconfig has no allowJs).
export interface BridgeOptions {
  sockPath: string;
  mcpBin?: string;
  timeoutMs?: number;
  pendingMs?: number;
  errFile?: string;
  args?: string[];
}
export interface BridgeImage {
  mimeType: string;
  data: string;
}
/** One reply line: tool result fields, or `error` (+ `remedy`) from the guard rails. */
export interface BridgeReply {
  isError: boolean;
  text: string;
  images: BridgeImage[];
  structured?: Record<string, unknown>;
  error?: string;
  remedy?: string;
}
export interface Bridge {
  sockPath: string;
  owned: Set<number>;
  listen(): Promise<void>;
  close(): void;
  __dropChild(): void;
}
export function createBridge(options: BridgeOptions): Bridge;
export function resolveActivePortFile(env?: NodeJS.ProcessEnv): string;
export function chromeIsArmed(env?: NodeJS.ProcessEnv): boolean;
export function extractPageId(reply: BridgeReply): number | null;
export function bridgeSocketPath(env?: NodeJS.ProcessEnv): string;
