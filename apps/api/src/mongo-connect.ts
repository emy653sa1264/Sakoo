import type { Connection, ConnectOptions } from 'mongoose';

const RETRY_MS = 3000;

/**
 * With lazyConnection mongoose starts connecting but never retries a failed
 * initial attempt (and the rejection would crash the process). Retry here so
 * the API boots with Mongo down and recovers once it is reachable.
 */
export function retryInitialConnect(
  connection: Connection,
  uri: string,
  options: ConnectOptions,
): Connection {
  let closed = false;
  connection.once('close', () => {
    closed = true;
  });
  const attempt = (first: boolean) => {
    const p = first ? connection.asPromise() : connection.openUri(uri, options);
    p.catch(() => {
      if (closed) return;
      setTimeout(() => {
        if (!closed) attempt(false);
      }, RETRY_MS).unref();
    });
  };
  attempt(true);
  return connection;
}
