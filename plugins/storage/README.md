# Storage

Browse a database's buckets, provision public/private buckets, upload files and see confirmation or rejection.

Open `layout storage.browser` or `open storage.browser`. A database connected through the Storage API or set in `pane.context.databaseId` opens directly; otherwise enter a database UUID. Add the Constructive extension and register a named Storage GraphQL API (default name `storage`, overridable via `pane.context.apiName`), then sign in to its linked auth API. Requests go through the Constructive facade; file bytes go directly to the object store with the issued URL and headers. Live uploads need HTTPS or localhost and a bucket CORS policy allowing the workspace origin and the signed upload headers.

The workspace demo provides a deterministic in-memory backend **only when the default Storage API is not configured**. Choose `project-files` for seeded successful and rejected files, or create a bucket and wait for provisioning. Upload a file twice to see deduplication; use a file with a different payload and a name ending in `.reject` to exercise rejection. Refreshing the whole page resets fixture data.

The package default export is the extension. Register it in the host's extensions and include its source in the Tailwind scan. Opening a file pushes a card onto the workspace drawer stack, with an image preview, details, download, copy link and delete, so the host needs a `WorkspaceDrawerProvider` from `@constructive-workspace/chrome/drawers`. Buckets are created and configured in the Blocks bucket sheet; temporary buckets cannot be created there. The bucket list is shown as a sidebar when the pane is at least 768px wide. Versions, rename and entity-scoped storage are not included.
