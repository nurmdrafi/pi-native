// Persistent MCP bridge: one chrome-devtools-mcp connection for the whole
// session = ONE Chrome Allow-dialog. Line-JSON protocol over a unix socket.
// Start: node mcp-bridge.mjs (foreground diagnostics; browser starts it on demand).
// Query (diagnostics): node mcp-client.mjs 'tool:{"json":"args"}' ...
// Stop:  node mcp-client.mjs __quit__   (banner in Chrome disappears)
// Core:  bridge-core.mjs (importable; tests run it against a stub MCP child)
import { bridgeSocketPath, createBridge } from './bridge-core.mjs';

const SOCK = bridgeSocketPath(); // BROWSER_BRIDGE_SOCK overrides bridge.sock
const bridge = createBridge({ sockPath: SOCK });

await bridge.listen();
process.on('SIGTERM', () => { bridge.close(); process.exit(0); });
process.on('SIGINT', () => { bridge.close(); process.exit(0); });
console.log('bridge listening on', SOCK);
