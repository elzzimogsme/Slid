import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import spec from '../../firestore.indexes.json';
import { setPlatform, type HttpRequest } from '../src/platform';
import { nodePlatform } from '../src/node-platform';
import { installFirestoreIndexes } from '../src/indexes';

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const saved = { ...process.env };
let calls: HttpRequest[] = [];

function fakeGoogle(answer: (req: HttpRequest, n: number) => { status: number; text?: string }) {
  calls = [];
  const cache = new Map<string, string>();
  setPlatform({
    ...nodePlatform,
    sleep: async () => {},
    cacheGet: (k) => cache.get(k) ?? null,
    cacheSet: (k, v) => void cache.set(k, v),
    fetch: async (req) => {
      if (req.url === 'https://oauth2.googleapis.com/token') return { status: 200, text: JSON.stringify({ access_token: 'tok', expires_in: 3600 }) };
      calls.push(req);
      const r = answer(req, calls.length);
      return { status: r.status, text: r.text ?? '{}' };
    },
  });
}

beforeEach(() => {
  delete process.env.FIRESTORE_EMULATOR_HOST;
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  process.env.FIREBASE_PROJECT_ID = 'my-proj';
  process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ project_id: 'my-proj', client_email: 'sa@my-proj.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
});
afterEach(() => {
  process.env = { ...saved };
  setPlatform(nodePlatform);
});

describe('installIndexes', () => {
  it('creates every composite index from firestore.indexes.json and reports ones that already exist', async () => {
    fakeGoogle((req, n) => (req.method === 'PATCH' ? { status: 200 } : n % 3 === 0 ? { status: 409, text: '{"error":{"message":"index already exists"}}' } : { status: 200 }));
    const r = await installFirestoreIndexes();
    const posts = calls.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(spec.indexes.length);
    expect(r.created.length + r.existing.length).toBe(spec.indexes.length);
    expect(r.failed).toEqual([]);
    // Exact request shape for the marketplace listing index.
    const i = spec.indexes.findIndex((x) => x.collectionGroup === 'marketListings' && x.fields[1]?.fieldPath === 'createdAt');
    expect(posts[i].url).toBe('https://firestore.googleapis.com/v1/projects/my-proj/databases/(default)/collectionGroups/marketListings/indexes');
    expect(posts[i].headers?.Authorization).toBe('Bearer tok');
    expect(JSON.parse(posts[i].body!)).toEqual({ queryScope: 'COLLECTION', fields: [{ fieldPath: 'status', order: 'ASCENDING' }, { fieldPath: 'createdAt', order: 'DESCENDING' }] });
    expect(r.ttl).toEqual(['rateLimits.expiresAt: on']);
    expect(r.summary).toMatch(/created/);
  });

  it('stops at the first permission error and explains which role to add', async () => {
    fakeGoogle(() => ({ status: 403, text: '{"error":{"message":"The caller does not have permission"}}' }));
    const r = await installFirestoreIndexes();
    expect(calls).toHaveLength(1);
    expect(r.failed[0]).toMatch(/403 The caller does not have permission/);
    expect(r.summary).toMatch(/Cloud Datastore Index Admin/);
    expect(r.summary).toMatch(/sa@my-proj\.iam\.gserviceaccount\.com/);
  });

  it('retries when Google asks it to slow down', async () => {
    let first = true;
    fakeGoogle((req) => {
      if (req.method === 'POST' && first) {
        first = false;
        return { status: 429 };
      }
      return { status: 200 };
    });
    const r = await installFirestoreIndexes();
    expect(r.created).toHaveLength(spec.indexes.length);
  });

  it('does nothing against the emulators', async () => {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
    fakeGoogle(() => ({ status: 500 }));
    const r = await installFirestoreIndexes();
    expect(calls).toHaveLength(0);
    expect(r.summary).toMatch(/Emulators/);
  });
});
