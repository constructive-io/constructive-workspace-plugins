# Pi Harness Chat

The Pi Chat and Pi Sessions panes are independently registered Workspace V2 panes. The chat UI also exports its transcript, composer, tool card, thinking block, message components, and queued prompts for hosts that want to compose their own surface.

## Try it

Run `pnpm dev`, open the localhost URL, and select **Pi Harness Chat** from the layout picker. Without credentials, the demo streams a deterministic conversation and waits for a tool decision. Use the **AI Providers** layout to connect a provider for a live session, or supply a supported provider credential such as `DEEPSEEK_API_KEY` in the server environment. Production demo builds use the mock.

The development bridge only accepts loopback, same-origin browser actions. Each live session starts with a fresh sample README. The demo permits Pi to read or edit only that file and delegate a short allowlist of read-only commands to bash. Even an allowed call requires an explicit approval. This is a sample workspace, not an arbitrary filesystem or shell sandbox.

Send a follow-up during a run to queue it for the next turn, or click **Steer** on the queued message to submit it to the current Pi turn. **Stop** cancels the current turn, including pending approvals. The composer shows the model, supported thinking levels, and Pi's context estimate when available. The session list and transcripts are in memory and aren't persisted by the workspace.

The live demo keeps up to 16 sessions. At capacity it retires the least recently used idle session with no open requests, queued prompts, or pending approvals. Reopening a retired session starts a fresh sample workspace.

## Connect another host

Add the extension to your Workspace store with `services.piChat` implementing `PiChatService`. The `/browser` export implements that contract over POST actions and server-sent snapshots; `/demo` provides the deterministic service. A Node host can use `/node` to wrap a Pi harness run with `createPiHarnessSession` and serve it with `servePiChat`. Supply a server-side tool policy, authorize each session request before resolving it, and close harness sessions when their host retires them. The Node export is not part of the browser entry point.

For API key and provider subscription login, add [Workspace inference](../inference/README.md). Pass its `runtime` to the harness as `session.modelRuntime` so Pi Chat uses the same account credentials.
