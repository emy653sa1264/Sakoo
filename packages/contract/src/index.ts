import createFetchClient, { type ClientOptions } from 'openapi-fetch';
import type { components, paths } from './generated/schema';

export type { components, paths };
export type HealthResponse = components['schemas']['HealthResponse'];

export function createClient(options: ClientOptions) {
  const http = createFetchClient<paths>(options);
  return {
    http,
    health: {
      /** Returns the health body for both 200 and 503 (degraded) responses. */
      async getHealth(): Promise<HealthResponse> {
        const { data, error } = await http.GET('/api/health');
        const body = data ?? error;
        if (!body) throw new Error('GET /api/health returned no body');
        return body;
      },
    },
  };
}
