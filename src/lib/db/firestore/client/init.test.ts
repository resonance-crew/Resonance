import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The browser's Firestore (Lite, and the full SDK an open thread loads) is made on the database the deployment
// names — the playground's own — so a friend trying the playground never writes to production's.

const initializeLite = vi.fn(() => ({ kind: 'lite' }));
const initializeFull = vi.fn(() => ({ kind: 'full' }));
vi.mock('firebase/firestore/lite', () => ({ initializeFirestore: initializeLite, connectFirestoreEmulator: vi.fn() }));
vi.mock('firebase/firestore', () => ({
  initializeFirestore: initializeFull,
  connectFirestoreEmulator: vi.fn(),
  collection: vi.fn(),
  doc: vi.fn(),
  limit: vi.fn(),
  onSnapshot: vi.fn(),
  orderBy: vi.fn(),
  query: vi.fn(),
  where: vi.fn(),
}));
vi.mock('@/lib/auth/firebase/client', () => ({
  EMULATOR_FIRESTORE_PORT: 8080,
  USE_FIREBASE_EMULATOR: false,
  ensureAppCheck: vi.fn(),
  getFirebaseClientApp: () => ({ name: '[DEFAULT]' }),
  getFirebaseClientAuth: vi.fn(),
}));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllEnvs());

describe('the browser’s Firestore', () => {
  it('opens the database the deployment names', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DATABASE_ID', 'playground');
    const { getClientDb } = await import('./init');
    getClientDb();
    expect(initializeLite).toHaveBeenCalledWith({ name: '[DEFAULT]' }, { ignoreUndefinedProperties: true }, 'playground');
  });

  it('opens (default) when none is named', async () => {
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DATABASE_ID', '');
    const { getClientDb } = await import('./init');
    getClientDb();
    expect(initializeLite).toHaveBeenCalledWith({ name: '[DEFAULT]' }, { ignoreUndefinedProperties: true });
  });
});

describe('under the playground', () => {
  it('refuses to open production’s database when none is named, in Lite and the full SDK alike', async () => {
    vi.stubEnv('NEXT_PUBLIC_PLAYGROUND', '1');
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DATABASE_ID', '');
    const { getClientDb } = await import('./init');
    expect(() => getClientDb()).toThrow(/database of its own/);
    const realtime = await import('./realtime');
    expect(() => realtime.listenDoc(['cards', 'x'], () => {}, () => {})).toThrow(/database of its own/);
    expect(initializeLite).not.toHaveBeenCalled();
    expect(initializeFull).not.toHaveBeenCalled();
  });
});

describe('firestoreDatabaseId', () => {
  it('takes a name, and treats blank or (default) as the default', async () => {
    const { firestoreDatabaseId } = await import('../databaseId');
    expect(firestoreDatabaseId('playground')).toBe('playground');
    expect(firestoreDatabaseId(' playground ')).toBe('playground');
    expect(firestoreDatabaseId('')).toBeUndefined();
    expect(firestoreDatabaseId('(default)')).toBeUndefined();
    expect(firestoreDatabaseId(undefined)).toBeUndefined();
  });
});
