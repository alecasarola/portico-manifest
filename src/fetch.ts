/** Limits of the reference validator (SPEC.md §7). */
export const LIMITS = {
  manifestBytes: 256 * 1024,
  keysBytes: 256 * 1024,
  pageBytes: 2 * 1024 * 1024,
  timeoutMs: 10000,
  redirects: 3,
  modules: 20,
  /** Attestations looked at, and distinct issuers whose keys are fetched. */
  attestations: 10,
  issuers: 5,
  /** One deadline for a whole validate() run. */
  totalMs: 30000,
};

export type Got =
  | { ok: true; status: number; url: string; text: string }
  | { ok: false; status?: number; error: 'timeout' | 'too large' | 'network' | 'bad url' | 'too many redirects' | `http ${number}` };

/**
 * GET [url] with a byte limit and a timeout, following up to 3 redirects.
 * Never throws.
 */
export async function get(url: string, opts: { maxBytes: number; timeoutMs?: number; fetch?: typeof fetch; bodyless?: boolean; signal?: AbortSignal }): Promise<Got> {
  const f = opts.fetch ?? fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), opts.timeoutMs ?? LIMITS.timeoutMs);
  const stop = () => ctl.abort();
  if (opts.signal?.aborted) ctl.abort();
  opts.signal?.addEventListener('abort', stop);
  try {
    let at = url;
    for (let hop = 0; ; hop++) {
      let u: URL;
      try {
        u = new URL(at);
      } catch {
        return { ok: false, error: 'bad url' };
      }
      if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, error: 'bad url' };
      const res = await f(u, { redirect: 'manual', signal: ctl.signal, headers: { accept: '*/*', 'user-agent': 'portico-validate/1.0' } });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        await res.body?.cancel();
        if (hop >= LIMITS.redirects) return { ok: false, error: 'too many redirects' };
        at = new URL(res.headers.get('location')!, u).toString();
        continue;
      }
      if (opts.bodyless || res.status >= 400) {
        await res.body?.cancel();
        return res.status < 400 ? { ok: true, status: res.status, url: at, text: '' } : { ok: false, status: res.status, error: `http ${res.status}` };
      }
      const declared = Number(res.headers.get('content-length'));
      if (declared > opts.maxBytes) {
        await res.body?.cancel();
        return { ok: false, status: res.status, error: 'too large' };
      }
      const chunks: Uint8Array[] = [];
      let size = 0;
      const reader = res.body!.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > opts.maxBytes) {
          await reader.cancel();
          return { ok: false, status: res.status, error: 'too large' };
        }
        chunks.push(value);
      }
      const all = new Uint8Array(size);
      let o = 0;
      for (const c of chunks) all.set(c, (o += c.byteLength) - c.byteLength);
      return { ok: true, status: res.status, url: at, text: new TextDecoder().decode(all) };
    }
  } catch (e) {
    return { ok: false, error: ctl.signal.aborted ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', stop);
  }
}
