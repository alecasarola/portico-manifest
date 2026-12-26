const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');

/** SHA-256 (hex) of [data]. */
export async function sha256(data: Uint8Array<ArrayBuffer> | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  return hex(await globalThis.crypto.subtle.digest('SHA-256', bytes));
}

/**
 * The fingerprint of a published version: one line `path<TAB>sha256\n` per
 * file, sorted by path (UTF-16 code units), then SHA-256 of the whole.
 * Paths are relative, with `/`, without a leading `/`.
 */
export async function contentHash(files: { path: string; sha256: string }[]): Promise<string> {
  const lines = [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map((f) => `${f.path}\t${f.sha256}\n`);
  return sha256(lines.join(''));
}
