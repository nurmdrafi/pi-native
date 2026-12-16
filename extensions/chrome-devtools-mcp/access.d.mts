export function accessLevel(tool: string, args: Record<string, unknown>): 'catalog' | 'open' | 'inspect' | 'interact' | 'developer' | 'blocked';
export function webOrigin(url: unknown): string | undefined;
