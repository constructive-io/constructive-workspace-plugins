// @vitest-environment jsdom
import {
  createWorkspaceStore,
  type OnboardingNavigation,
} from '@constructive-workspace/core';
import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

import { ProviderConnection } from './connection.tsx';
import inference from './index.ts';
import type { InferenceService, InferenceSnapshot } from './model.ts';

it('filters the API-key group and keeps manual OAuth input behind a disclosure', async () => {
  vi.stubGlobal('React', React);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const dispatch = vi
    .fn<InferenceService['dispatch']>()
    .mockResolvedValue(undefined);
  let snapshot: InferenceSnapshot = {
    ready: true,
    configured: false,
    providers: [
      {
        id: 'anthropic',
        name: 'Anthropic',
        oauthName: 'Claude Pro / Max',
        methods: ['oauth', 'api_key'],
        models: [],
      },
      { id: 'deepseek', name: 'DeepSeek', methods: ['api_key'], models: [] },
    ],
  };
  const listeners = new Set<() => void>();
  const service: InferenceService = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch,
  };
  const button = (label: string) =>
    [...document.querySelectorAll('button')].find((element) =>
      element.textContent?.trim().startsWith(label)
    )!;

  try {
    await act(async () =>
      root.render(<ProviderConnection service={service} />)
    );
    expect(
      container.querySelector('[aria-label="Subscriptions"]')?.textContent
    ).toContain('Claude Pro / Max');
    expect(
      container.querySelector('[aria-label="API key providers"]')
    ).toBeNull();
    await act(async () => button('Show more options').click());
    const filter = container.querySelector('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value'
      )!.set!.call(filter, 'deep');
      filter.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(
      container.querySelector('[aria-label="API key providers"]')?.textContent
    ).toContain('DeepSeek');
    expect(
      container.querySelector('[aria-label="API key providers"]')?.textContent
    ).not.toContain('Anthropic');
    await act(async () => button('Claude Pro / Max').click());
    expect(button('Claude Pro / Max').getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      'Connect with Claude'
    );
    await act(async () => button('Connect').click());
    expect(dispatch).toHaveBeenCalledWith({
      action: 'connect',
      provider: 'anthropic',
      method: 'oauth',
    });
    await act(async () => {
      snapshot = {
        ...snapshot,
        login: {
          id: 'login',
          provider: 'anthropic',
          method: 'oauth',
          message: 'Waiting',
          url: 'https://example.test/login',
          prompt: {
            id: 'prompt',
            type: 'manual_code',
            message: 'Paste your authorization code',
          },
        },
      };
      listeners.forEach((listener) => listener());
    });
    const disclosure = button('Claude didn’t return');
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(disclosure.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('input[name="response"]')).toBeNull();
    await act(async () => disclosure.click());
    expect(disclosure.getAttribute('aria-expanded')).toBe('true');
    expect(document.querySelector('input[name="response"]')).not.toBeNull();
    await act(async () => root.render(null));
    await act(async () =>
      root.render(<ProviderConnection service={service} />)
    );
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => button('Resume connection').click());
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain(
      'Connect with Claude'
    );
    expect(button('Claude didn’t return').getAttribute('aria-expanded')).toBe(
      'false'
    );
    await act(async () => root.render(null));
    await act(async () =>
      root.render(<ProviderConnection service={service} />)
    );
    const pendingSnapshot = snapshot;
    await act(async () => {
      snapshot = {
        ...snapshot,
        login: undefined,
        error: 'Could not connect to the provider.',
      };
      listeners.forEach((listener) => listener());
    });
    expect(container.querySelector('[role="alert"]')?.textContent).toBe(
      'Could not connect to the provider.'
    );
    await act(async () => {
      snapshot = pendingSnapshot;
      listeners.forEach((listener) => listener());
    });
    await act(async () => button('Resume connection').click());
    await act(async () => button('Cancel').click());
    expect(dispatch).toHaveBeenCalledWith({ action: 'cancel', id: 'login' });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});

it('registers provider settings and guards onboarding navigation using current connection status', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  let snapshot: InferenceSnapshot = {
    ready: true,
    configured: false,
    providers: [],
  };
  const listeners = new Set<() => void>();
  const service: InferenceService = {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispatch: async () => {},
  };
  const store = createWorkspaceStore({
    extensions: [inference],
    services: { inference: service },
  });
  const Step = store.registry.onboardingSteps.get(
    'inference.providers'
  )!.Visual;
  const settings = store.registry.settingsSections.get('inference.providers');
  const setNavigation = vi.fn<(navigation: OnboardingNavigation) => void>();
  const navigation = () => setNavigation.mock.lastCall![0];
  try {
    expect(settings).toMatchObject({ title: 'AI Providers', group: 'Agent' });
    await act(async () =>
      root.render(<Step store={store} setNavigation={setNavigation} />)
    );
    expect(navigation().disabled).toBe(true);
    await expect(navigation().onNext!()).resolves.toBe(false);
    await act(async () => {
      snapshot = { ...snapshot, configured: true };
      listeners.forEach((listener) => listener());
    });
    expect(navigation().disabled).toBe(false);
    await expect(navigation().onNext!()).resolves.toBe(true);
    snapshot = { ...snapshot, configured: false };
    await expect(navigation().onNext!()).resolves.toBe(false);
    const unconfiguredStore = createWorkspaceStore({ extensions: [inference] });
    await act(async () =>
      root.render(
        <Step store={unconfiguredStore} setNavigation={setNavigation} />
      )
    );
    expect(container.textContent).toContain(
      'This app has not configured inference.'
    );
    expect(navigation()).toEqual({ disabled: false });
  } finally {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
