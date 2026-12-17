export function accessLevel(tool: string, args: Record<string, unknown>): 'catalog' | 'open' | 'inspect' | 'interact' | 'developer' | 'blocked';
export function webOrigin(url: unknown): string | undefined;
export function siteApprovalOrigin(tool: string, args: Record<string, unknown>, origin: string, destination?: string): string | undefined;
export function localTaskUrl(url: unknown): URL | undefined;
