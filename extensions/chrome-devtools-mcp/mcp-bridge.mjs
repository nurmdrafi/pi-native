// Persistent MCP bridge: one chrome-devtools-mcp connection for the whole
// session = ONE Chrome Allow-dialog. Line-JSON protocol over a unix socket.
// Start: nohup node mcp-bridge.mjs >/tmp/mcp-bridge.log 2>&1&   (the browser
// tool starts it itself when the socket is dead)
// Query (diagnostics): node mcp-client.mjs 'tool:{"json":"args"}' ...
// Stop:  node mcp-client.mjs __quit__   (banner in Chrome disappears)
// Core:  bridge-core.mjs (importable; tests run it against a stub MCP child)
import { bridgeSocketPath, createBridge } from './bridge-core.mjs';

const SOCK = bridgeSocketPath(); // BROWSER_BRIDGE_SOCK overrides bridge.sock
const bridge = createBridge({ sockPath: SOCK });

process.on('SIGTERM', () => { bridge.close(); process.exit(0); });
process.on('SIGINT', () => { bridge.close(); process.exit(0); });

await bridge.listen();
console.log('bridge listening on', SOCK);
