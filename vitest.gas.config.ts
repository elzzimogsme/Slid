// Runs the SAME integration tests against the Apps Script backend adapters (Firestore REST, token verification,
// next/server shim) talking to the Firebase emulators. If these pass, the adapters honour the Admin-SDK contract.
import { defineConfig } from 'vitest/config';
import path from 'node:path';

const d = import.meta.dirname;
const gas = (p: string) => path.resolve(d, 'gas/src', p);

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@\/lib\/server\/admin$/, replacement: gas('admin.ts') },
      { find: /^\.\/admin$/, replacement: gas('admin.ts') },
      { find: /^\.\/reporting$/, replacement: gas('shims/reporting.ts') },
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
