// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';

// Joining a device's answers to the account at sign-in (journey §5): they leave the device once the server has them,
// never before — the flow test found a claim that failed had already wiped them.

const api = vi.hoisted(() => ({ fail: null as null | (() => Error), calls: 0 }));
vi.mock('@/lib/db/firestore/client/api', async () => {
  const real = await vi.importActual<typeof import('@/lib/db/firestore/client/api')>('@/lib/db/firestore/client/api');
  return {
    ...real,
    callApi: async () => {
      api.calls += 1;
      if (api.fail) throw api.fail();
      return { joined: 1 };
    },
  };
});

import { ApiError } from '@/lib/db/firestore/client/api';
import { readLocalAnswers, setLocalAnswer, usePlaygroundClaim } from './client';

beforeEach(() => {
  window.localStorage.clear();
  api.fail = null;
  api.calls = 0;
  setLocalAnswer('dream', 'working');
});

describe('usePlaygroundClaim', () => {
  it('clears the device once the server has its answers, and says how many joined', async () => {
    const onJoined = vi.fn();
    renderHook(() => usePlaygroundClaim('me', onJoined));
    await waitFor(() => expect(onJoined).toHaveBeenCalledWith(1));
    expect(readLocalAnswers()).toEqual({});
  });

  it('keeps them on the device when the claim never reached the server', async () => {
    api.fail = () => new TypeError('Failed to fetch');
    const onJoined = vi.fn();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderHook(() => usePlaygroundClaim('me', onJoined));
    await waitFor(() => expect(api.calls).toBe(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(readLocalAnswers().dream?.optionId).toBe('working');
    expect(onJoined).not.toHaveBeenCalled();
  });

  it('clears them when the server turned the claim down for good (a 4xx)', async () => {
    api.fail = () => new ApiError(400, 'invalid_request', 'bad');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    renderHook(() => usePlaygroundClaim('me', vi.fn()));
    await waitFor(() => expect(readLocalAnswers()).toEqual({}));
  });
});
