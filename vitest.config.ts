import { defineConfig } from 'vitest/config';
import path from 'node:path';

const d = import.meta.dirname;
const gas = (p: string) => path.resolve(d, 'gas/src', p);

// The backend runs on Google Apps Script, so tests run the real server modules on the Apps Script adapters
// (Firestore REST, Identity Toolkit token checks) against the Firebase emulators.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^firebase-admin\/firestore$/, replacement: gas('firestore.ts') },
      { find: /^firebase-admin\/auth$/, replacement: gas('auth.ts') },
      { find: /^next\/server$/, replacement: gas('shims/next-server.ts') },
      { find: /^server-only$/, replacement: path.resolve(d, 'tests/stubs/server-only.ts') },
      { find: /^@\//, replacement: path.resolve(d, 'src') + '/' },
    ],
  },
  test: {
    environment: 'node',
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    setupFiles: ['gas/test/setup.ts'],
    env: {
      FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080',
      FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
      FIREBASE_STORAGE_EMULATOR_HOST: '127.0.0.1:9199',
      GCLOUD_PROJECT: 'demo-slid',
      FIREBASE_PROJECT_ID: 'demo-slid',
      FIREBASE_STORAGE_BUCKET: 'demo-slid.appspot.com',
    },
  },
});
