import {
  createFormsService,
  createInMemoryFormPageAdapter,
  toFormPageContent,
  type FormsService,
} from '@constructive-workspace/forms';
import { tableToFormDocument, type MetaTable } from 'meta-to-blocks';

const CONTACTS_TABLE: MetaTable = {
  name: 'contacts',
  fields: [
    { name: 'id', type: { pgType: 'uuid' }, isNotNull: true, hasDefault: true },
    { name: 'full_name', type: { pgType: 'text' }, isNotNull: true },
    { name: 'email', type: { pgType: 'text' }, isNotNull: true },
    { name: 'company', type: { pgType: 'text' }, isNotNull: false },
    { name: 'notes', type: { pgType: 'text' }, isNotNull: false },
  ],
  constraints: {
    primaryKey: { fields: [{ name: 'id' }] },
  },
};

const PROJECTS_TABLE: MetaTable = {
  name: 'projects',
  fields: [
    { name: 'id', type: { pgType: 'uuid' }, isNotNull: true, hasDefault: true },
    { name: 'title', type: { pgType: 'text' }, isNotNull: true },
    { name: 'owner_email', type: { pgType: 'text' }, isNotNull: true },
    { name: 'budget', type: { pgType: 'numeric' }, isNotNull: false },
    { name: 'target_date', type: { pgType: 'date' }, isNotNull: false },
  ],
  constraints: {
    primaryKey: { fields: [{ name: 'id' }] },
  },
};

const INVOICES_TABLE: MetaTable = {
  name: 'invoices',
  fields: [
    { name: 'id', type: { pgType: 'uuid' }, isNotNull: true, hasDefault: true },
    { name: 'invoice_number', type: { pgType: 'text' }, isNotNull: true },
    { name: 'customer_email', type: { pgType: 'text' }, isNotNull: true },
    { name: 'amount_cents', type: { pgType: 'int4' }, isNotNull: true },
    { name: 'paid', type: { pgType: 'bool' }, isNotNull: false },
  ],
  constraints: {
    primaryKey: { fields: [{ name: 'id' }] },
  },
};

export const SAMPLE_TABLES: MetaTable[] = [
  CONTACTS_TABLE,
  PROJECTS_TABLE,
  INVOICES_TABLE,
];

export function createKitchenSinkFormsService(): FormsService {
  const siteOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:5173';
  const adapter = createInMemoryFormPageAdapter({
    siteOrigin,
    routePrefix: '/forms',
  });

  const contactsDoc = tableToFormDocument(CONTACTS_TABLE, {
    title: 'Contact Intake',
  });
  const projectsDoc = tableToFormDocument(PROJECTS_TABLE, {
    title: 'Project Brief',
  });

  void adapter
    .saveFormPage({
      slug: 'contact-intake',
      content: toFormPageContent(contactsDoc),
    })
    .then((saved) =>
      adapter.publishFormPage({
        pageId: saved.id,
        slug: saved.formSlug,
        commitId: saved.commitId ?? 'commit-1',
      })
    );

  void adapter.saveFormPage({
    slug: 'project-brief',
    content: toFormPageContent(projectsDoc),
  });

  return createFormsService({
    adapter,
    tables: SAMPLE_TABLES,
    siteOrigin,
    routePrefix: '/forms',
  });
}
