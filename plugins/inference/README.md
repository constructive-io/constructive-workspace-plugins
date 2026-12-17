# Workspace inference

Connect AI providers once per account and use the same Pi model runtime for chat or an app-specific agent. This extension provides an **AI Providers** pane and a reusable `ProviderConnection` block for onboarding and settings.

## Minimal host setup

On the Node host, pass a private, account-scoped path (or a `CredentialStore` from your own vault). Pi creates the default credential file with mode `0600`. Do not point this at a browser-accessible directory or your Pi CLI's credentials.

Amazon Bedrock and Google Vertex AI are disabled by default. A trusted host can enable its own preconfigured identities by passing `{ allowHostCloudCredentials: true }` to the inference setup and to `getConnectedModels`. Browser setup never accepts a host credential path or AWS profile.

```ts
import {
  createInference,
  serveInference,
} from '@constructive-workspace/plugin-inference/node';

const { runtime, service } = await createInference({ authPath });
app.use('/inference', (req, res) =>
  serveInference(req, res, async () =>
    (await authorizeAccountAndOrigin(req)) ? service : undefined
  )
);
```

The host must check the authenticated account for **every** request and enforce same-origin/CSRF protection on POST. Resolve a different service per account in a shared host. Use HTTPS outside loopback. Entered keys and manual codes are sent directly to the same-origin host; status and server events never return stored credentials. Status identifies available connections, not whether a stored credential is still valid. Call `service.close()` on retirement to cancel outstanding login. Browser-based subscription flows are provided by Pi; for a remote host, a provider's loopback callback may require the manual-code fallback.

In the Workspace app:

```tsx
import inference, {
  ProviderConnection,
  useInference,
} from '@constructive-workspace/plugin-inference';
import { createBrowserInference } from '@constructive-workspace/plugin-inference/browser';

const service = createBrowserInference('/inference');
const store = createWorkspaceStore({
  extensions: [inference],
  services: { inference: service },
});

// Or render <ProviderConnection service={service} /> directly.
// useInference(service).configured is the readiness signal for onboarding.
```

To use those connections with Pi Chat, call `getConnectedModels(runtime)` from the Node entry and pass `session: { modelRuntime: runtime, model, scopedModels }` to `createPiHarnessSession`, along with your app's tool policy. The demo in `apps/demo/src/pi-dev-server.ts` shows the complete wiring. Choose tools that operate on your app's documents or other narrowly scoped resources.

`InferenceOnboardingStep` and `InferenceSettingsSection` are the shared block wrapped for the starter's upcoming registration contract. The step disables Next until inference is configured. Register the two visuals once the host has upgraded to a starter revision with onboarding and settings support.

## Demo

Run `pnpm dev` and open the loopback URL printed by Vite. In the layout picker, open **AI Providers** to connect a subscription or expand **Show more options** for API keys. Then open **Pi Harness Chat**. Dev chat uses the mock before a provider is available and the shared live runtime afterward. Production demo builds use the mock only. The demo keeps credentials in `~/.config/constructive-workspace/plugins-demo/auth.json`; override that path with `WORKSPACE_INFERENCE_AUTH_PATH`.
