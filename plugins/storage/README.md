# Storage

Browse a database's buckets, provision public/private buckets, upload files, see confirmation or rejection, and copy `bucket_id`, `file_id`, and `key` for use in flows.

Open `layout storage.browser` or `open storage.browser`. Use a database UUID, or set `pane.context.databaseId` in a host layout. Add the Constructive extension and register a named Storage GraphQL API (default name `storage`, overridable via `pane.context.apiName`), then sign in to its linked auth API. Requests go through the Constructive facade; file bytes go directly to the object store with the issued URL and headers. Live uploads need HTTPS or localhost and a bucket CORS policy allowing the workspace origin and the signed upload headers.

The workspace demo provides a deterministic in-memory backend **only when the default Storage API is not configured**. The default demo database UUID is shown in the Database ID field. Choose `project-files` for seeded successful and rejected files, or create a bucket and wait for provisioning. Upload a file twice to see deduplication; use a file with a different payload and a name ending in `.reject` to exercise rejection. Refreshing the whole page resets fixture data.

The package default export is the extension. Register it in the host's extensions and include its source in the Tailwind scan. Files can be previewed, downloaded and deleted. Versions, rename and entity-scoped storage are not included. Previews open in a workspace drawer, so the app needs `WorkspaceDrawerProvider`.
