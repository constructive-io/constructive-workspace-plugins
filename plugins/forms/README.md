# @constructive-workspace/forms

Workspace plugin for building, saving, and publishing table-backed forms on top of `@constructive-forms/builder` and `createSitePageFormAdapter`.

## What it provides

- **Per-table Forms view (`forms.list`)** — Filter saved forms by table, inspect Draft vs Published status, create a form for any table (or form-first), publish commits, and copy `/forms/<slug>` share links.
- **CardStack Form Builder (`openFormBuilderCard` / `forms.builder`)** — Opens `<FormBuilderStudio>` inside the workspace CardStack with a standardized header, table binding, save/publish controls, and `/forms/<slug>` link sharing.
- **Host persistence (`createFormsService`)** — Connects directly to a generated Constructive SDK ORM client via `createSitePageFormAdapter`, or runs offline with `createInMemoryFormPageAdapter`.
- **Page Context integration** — Emits `@constructive-io/data/page-context` DOM attributes and registers live state + `agentic-kit` actions with `@constructive-workspace/page-context`.
