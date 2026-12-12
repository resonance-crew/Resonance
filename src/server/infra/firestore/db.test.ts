import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// How the server's Firestore client is made: gRPC unless a deployment asks for
// REST (to compare cold starts), and the push SDK only loaded to send a push.

const apps: object[] = [];
vi.mock('firebase-admin/app', () => ({
  getApps: () => apps,
  getApp: () => apps[0],
  initializeApp: vi.fn(() => {
    const app = { name: '[DEFAULT]' };
    apps.push(app);
    return app;
  }),
  cert: vi.fn(() => ({})),
  applicationDefault: vi.fn(() => ({})),
}));
const getFirestore = vi.fn(() => ({ kind: 'grpc' }));
const initializeFirestore = vi.fn(() => ({ kind: 'rest' }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore, initializeFirestore }));
let messagingLoaded = false;
vi.mock('firebase-admin/messaging', () => {
  messagingLoaded = true;
  return { getMessaging: () => ({ kind: 'messaging' }) };
});

const { getAdminDb, getAdminMessaging, prefersRest } = await import('./db');

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('getAdminDb', () => {
  it('speaks gRPC by default', () => {
    vi.stubEnv('FIRESTORE_PREFER_REST', '');
    expect(getAdminDb()).toEqual({ kind: 'grpc' });
    expect(initializeFirestore).not.toHaveBeenCalled();
  });

  it('speaks REST when the deployment asks (FIRESTORE_PREFER_REST=1), on the app the auth module may already have made', () => {
    vi.stubEnv('FIRESTORE_PREFER_REST', '1');
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '');
    expect(getAdminDb()).toEqual({ kind: 'rest' });
    expect(initializeFirestore).toHaveBeenCalledWith(apps[0], { preferRest: true });
  });

  it("reads and writes the database the deployment names (the playground's), never (default) behind its back", () => {
    vi.stubEnv('FIRESTORE_PREFER_REST', '');
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DATABASE_ID', 'playground');
    getAdminDb();
    expect(getFirestore).toHaveBeenCalledWith('playground');

    vi.stubEnv('FIRESTORE_PREFER_REST', '1');
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '');
    getAdminDb();
    expect(initializeFirestore).toHaveBeenCalledWith(apps[0], { preferRest: true }, 'playground');
  });

  it('without a database named, (default) as ever', () => {
    vi.stubEnv('FIRESTORE_PREFER_REST', '');
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DATABASE_ID', '');
    getAdminDb();
    expect(getFirestore).toHaveBeenCalledWith();
  });

  it('refuses to open (default) under the playground — a build missing its database never writes production — but not against the emulator', () => {
    vi.stubEnv('NEXT_PUBLIC_PLAYGROUND', '1');
    vi.stubEnv('NEXT_PUBLIC_FIRESTORE_DATABASE_ID', '');
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '');
    expect(() => getAdminDb()).toThrow(/database of its own/);
    expect(getFirestore).not.toHaveBeenCalled();
    vi.stubEnv('FIRESTORE_EMULATOR_HOST', '127.0.0.1:8080');
    getAdminDb();
    expect(getFirestore).toHaveBeenCalledWith();
  });

  it('never asks for REST against the emulator (its REST client wants Google credentials)', () => {
    expect(prefersRest({ FIRESTORE_PREFER_REST: '1', FIRESTORE_EMULATOR_HOST: '127.0.0.1:8080' })).toBe(false);
    expect(prefersRest({ FIRESTORE_PREFER_REST: '1' })).toBe(true);
    expect(prefersRest({})).toBe(false);
  });
});

describe('getAdminMessaging', () => {
  it('loads the push SDK only when a push is sent', async () => {
    getAdminDb();
    expect(messagingLoaded).toBe(false);
    expect(await getAdminMessaging()).toEqual({ kind: 'messaging' });
    expect(messagingLoaded).toBe(true);
  });
});
