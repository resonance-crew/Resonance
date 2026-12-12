import { getApp } from 'firebase-admin/app';
import { getFirestore, initializeFirestore, type Firestore } from 'firebase-admin/firestore';
import type { Messaging } from 'firebase-admin/messaging';
import { deploymentDatabaseId } from '@/lib/db/firestore/databaseId';
import { ensureAdminApp } from '../firebase/app';

/** The server's Firestore, as infra code names it (application services never see it). */
export type AdminDb = Firestore;

/**
 * `FIRESTORE_PREFER_REST=1` has the Firestore client speak HTTP/1.1 REST
 * instead of gRPC (every call the server makes is unary or a query; it holds
 * no listeners): a cold start then loads no gRPC stack and opens no HTTP/2
 * channel, possibly at some cost per call on a warm instance. Off unless set,
 * so it can be compared on a deployment (Server-Timing on every v1 answer,
 * lib/api/v1/http). Never against the emulator: the REST client insists on
 * Google credentials, which the emulator doesn't have.
 */
export function prefersRest(env: Record<string, string | undefined> = process.env): boolean {
  return env.FIRESTORE_PREFER_REST === '1' && !env.FIRESTORE_EMULATOR_HOST;
}

export function getAdminDb(): AdminDb {
  // The one admin app (infra/firebase/app), which Auth or App Check may have made already; Firestore's settings are this module's.
  ensureAdminApp();
  // Asking again with the same settings answers the same instance. A deployment that names a database of its own
  // (the playground's) reads and writes only that one.
  const database = deploymentDatabaseId(!!process.env.FIRESTORE_EMULATOR_HOST);
  if (prefersRest()) {
    return database ? initializeFirestore(getApp(), { preferRest: true }, database) : initializeFirestore(getApp(), { preferRest: true });
  }
  return database ? getFirestore(database) : getFirestore();
}

/**
 * FCM through the same admin app (push: `src/lib/push`) — loaded when a push
 * is first sent, after a response, rather than by every function that
 * touches Firestore.
 */
export async function getAdminMessaging(): Promise<Messaging> {
  getAdminDb();
  const { getMessaging } = await import('firebase-admin/messaging');
  return getMessaging();
}
