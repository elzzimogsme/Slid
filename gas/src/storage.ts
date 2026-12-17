/** Just enough Cloud Storage JSON API for post-image verification (replaces firebase-admin/storage). */
import { platform } from './platform';
import { authHeader, emulators } from './google-auth';

function base() {
  const host = emulators.storage();
  return host ? `http://${host}/storage/v1` : 'https://storage.googleapis.com/storage/v1';
}

class StorageFile {
  constructor(
    readonly bucket: { name: string },
    private path: string,
  ) {}
  private url() {
    return `${base()}/b/${encodeURIComponent(this.bucket.name)}/o/${encodeURIComponent(this.path)}`;
  }
  private async req(method: string, body?: unknown) {
    const res = await platform().fetch({
      url: this.url(),
      method,
      headers: { 'Content-Type': 'application/json', ...(await authHeader(emulators.storage())) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: res.text ? JSON.parse(res.text) : {} };
  }
  async exists(): Promise<[boolean]> {
    const r = await this.req('GET');
    if (r.status === 404) return [false];
    if (r.status >= 400) throw new Error(`Storage error ${r.status}`);
    return [true];
  }
  async getMetadata(): Promise<[Record<string, any>]> {
    const r = await this.req('GET');
    if (r.status >= 400) throw new Error(`Storage error ${r.status}`);
    return [r.json];
  }
  async setMetadata(meta: Record<string, unknown>) {
    const r = await this.req('PATCH', meta);
    if (r.status >= 400) throw new Error(`Storage error ${r.status}`);
  }
}

export function getStorage(bucketName: string) {
  return { bucket: () => ({ name: bucketName, file: (p: string) => new StorageFile({ name: bucketName }, p) }) };
}
