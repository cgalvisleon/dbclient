import { ConnectionConfig } from './types';

// MongoDB connection strings: which hosts they name (for SSH tunnels) and how to point one at
// another address. Kept apart from the driver so sshTunnel.ts can use it without a cycle.

export const MONGO_BY_HOST = 'host and port';
export const MONGO_BY_URI = 'connection string';

export function usesMongoUri(options: ConnectionConfig['options']): boolean {
  return options.connectBy === MONGO_BY_URI;
}

/** Hosts of a `mongodb://` connection string; `srv` for `mongodb+srv://` (resolved through DNS). */
export function mongoUriHosts(uri: string): { srv: boolean; hosts: { host: string; port: number }[] } {
  const m = /^(mongodb(?:\+srv)?):\/\/(?:[^@/]*@)?([^/?]*)/i.exec(uri.trim());
  if (!m) {
    throw new Error('The connection string must start with mongodb:// or mongodb+srv://');
  }
  const srv = m[1].toLowerCase() === 'mongodb+srv';
  const hosts = m[2]
    .split(',')
    .filter(Boolean)
    .map((h) => {
      const hm = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(h);
      return { host: (hm?.[1] ?? h).replace(/^\[|\]$/g, ''), port: Number(hm?.[2] || 27017) };
    });
  return { srv, hosts };
}

/** The connection string pointed at one address (for an SSH tunnel); credentials, path and options kept. */
export function withMongoAddress(uri: string, host: string, port: number): string {
  return uri.trim().replace(/^(mongodb(?:\+srv)?):\/\/((?:[^@/]*@)?)([^/?]*)/i, (_all, _scheme, auth) => `mongodb://${auth}${host}:${port}`);
}

