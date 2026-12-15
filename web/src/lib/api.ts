import type { AppSettings, Channel, Company, FeedJob, JobState } from './types.ts';

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

/** The server refused the Telegram init data: it expired (24 h) or is not the owner's. Reopening helps. */
export const sessionEnded = (e: unknown) => e instanceof ApiError && e.status === 401;

export function apiClient(baseUrl: string, initData: string, fetchFn: typeof fetch = fetch) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!initData) throw new ApiError(0, 'no_telegram');
    let r: Response;
    try {
      r = await fetchFn(base + path, {
        method,
        headers: {
          'x-telegram-init-data': initData,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'network');
    }
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw new ApiError(r.status, typeof data?.error === 'string' ? data.error : 'error');
    return data as T;
  }

  return {
    feed: () => call<{ jobs: FeedJob[]; updatedAt: string | null }>('GET', '/feed'),
    setState: (id: number, state: JobState) => call<{ ok: true }>('POST', `/jobs/${id}/state`, { state }),
    opened: (id: number) => call<{ ok: true }>('POST', `/jobs/${id}/opened`),
    settings: () => call<AppSettings>('GET', '/settings'),
    patchSettings: (p: Partial<AppSettings>) => call<AppSettings>('PATCH', '/settings', p),
    companies: () => call<Company[]>('GET', '/companies'),
    addCompany: (url: string, name?: string) => call<Company>('POST', '/companies', { url, name }),
    setCompanyEnabled: (id: number, enabled: boolean) =>
      call<{ ok: true }>('PATCH', `/companies/${id}`, { enabled }),
    channels: () => call<Channel[]>('GET', '/channels'),
    addChannel: (input: string) => call<Channel>('POST', '/channels', { input }),
    setChannelEnabled: (id: number, enabled: boolean) =>
      call<{ ok: true }>('PATCH', `/channels/${id}`, { enabled }),
  };
}

export type Api = ReturnType<typeof apiClient>;
