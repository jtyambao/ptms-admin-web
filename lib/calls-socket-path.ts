// Where the calls Socket.IO endpoint lives for a given REST API address.
//
// Render serves the API at the site root (https://host/api/v1), so the socket is https://host/socket.io, WebSocket only.
// The MIS server publishes the API under a prefix (https://host/ptms/api/v1) and only forwards /ptms/ to it, so the socket
// is https://host/ptms/socket.io. Until MIS also forwards WebSocket upgrades, the plain HTTP long-polling fallback is
// allowed there too; with no prefix the behaviour is exactly what it was before.
export interface CallsSocketTarget {
  origin: string;
  path: string;
  transports: ('websocket' | 'polling')[];
}

export function callsSocketTarget(apiBaseUrl: string): CallsSocketTarget {
  const url = new URL(apiBaseUrl);
  const prefix = url.pathname.replace(/\/+$/, '').replace(/\/api\/v1$/, '');
  return prefix
    ? { origin: url.origin, path: `${prefix}/socket.io`, transports: ['polling', 'websocket'] }
    : { origin: url.origin, path: '/socket.io', transports: ['websocket'] };
}
