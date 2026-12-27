import { buildFindOneDocument, type RowKey } from '@constructive-io/data';
import {
  formatColumnValue,
  gridRelations,
  RelationSection,
  resolveDownloadUrl,
  useSheetsContext,
  useTableModel,
  type SheetsRowIdentifier,
} from '@constructive-io/sheets';
import { Button } from '@constructive-io/ui/button';
import type { WorkspaceStore } from '@constructive-workspace/core';
import {
  useWorkspaceDrawers,
  type DrawerSpec,
} from '@constructive-workspace/chrome/drawers';
import { useQuery } from '@tanstack/react-query';

import { SheetsRoot } from './sheets-root.tsx';

type FileValue = {
  id?: string;
  url?: string;
  filename?: string;
  mime?: string;
};

function FilePreview({ file }: { file: FileValue }) {
  const { storage, scopeKey } = useSheetsContext();
  const { data: url } = useQuery({
    queryKey: ['sheets-file', scopeKey, file.id, file.url],
    queryFn: async () => {
      if (file.url) return file.url;
      if (!file.id || !storage?.execute) return null;
      return resolveDownloadUrl(storage.execute, storage.endpoint, file.id);
    },
  });
  const name = file.filename ?? file.id ?? 'File';
  if (!url || !/^https?:/.test(url))
    return <p className="text-xs text-muted-foreground">{name}</p>;
  return (
    <figure className="grid gap-1">
      {file.mime?.startsWith('image/') && (
        <img src={url} alt={name} className="max-h-64 rounded-md" />
      )}
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="text-xs text-primary underline"
      >
        {name}
      </a>
    </figure>
  );
}

type RecordProps = {
  store: WorkspaceStore;
  table: string;
  recordId: SheetsRowIdentifier;
  onEdit?: () => void;
};

function Record({ store, table, recordId, onEdit }: RecordProps) {
  const drawers = useWorkspaceDrawers();
  const { execute, scopeKey } = useSheetsContext();
  const { model, error } = useTableModel(table);
  const record = useQuery({
    queryKey: ['sheets-record', scopeKey, model?.key, recordId],
    enabled: Boolean(model),
    queryFn: async () => {
      const key = (
        typeof recordId === 'object'
          ? recordId
          : { [model!.primaryKey[0]!]: recordId }
      ) as RowKey;
      const query = buildFindOneDocument(model!, key);
      return query.read(await execute(query.document, query.variables));
    },
  });
  const failure = error ?? record.error;
  if (failure)
    return <p className="p-6 text-sm text-destructive">{failure.message}</p>;
  if (!model || record.isLoading)
    return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  const row = record.data;
  if (!row)
    return (
      <p className="p-6 text-sm text-muted-foreground">
        This record no longer exists.
      </p>
    );
  return (
    <div className="grid content-start gap-4 overflow-auto p-6">
      {onEdit && (
        <Button size="sm" className="justify-self-start" onClick={onEdit}>
          Edit record
        </Button>
      )}
      <dl className="grid gap-3">
        {model.columns
          .filter((column) => column.readable)
          .map((column) => (
            <div key={column.name}>
              <dt className="text-xs text-muted-foreground">{column.name}</dt>
              <dd className="text-sm break-words">
                {column.value.file && row[column.name] ? (
                  [row[column.name]]
                    .flat()
                    .map((file, index) => (
                      <FilePreview key={index} file={file as FileValue} />
                    ))
                ) : (
                  <span>{formatColumnValue(column, row[column.name])}</span>
                )}
              </dd>
            </div>
          ))}
      </dl>
      {gridRelations(model).map((relation) => (
        <RelationSection
          key={relation.fieldName}
          table={model}
          relation={relation}
          row={row}
          rowIdentifier={recordId}
          isDraft={false}
          onInvalidateData={() => void record.refetch()}
          onOpenRecord={(linked) =>
            drawers.push(
              recordDrawer({
                store,
                table: linked.tableName,
                recordId: (Object.keys(linked.key).length === 1
                  ? Object.values(linked.key)[0]
                  : linked.key) as SheetsRowIdentifier,
              })
            )
          }
        />
      ))}
    </div>
  );
}

function RecordDrawer(props: RecordProps) {
  return (
    <SheetsRoot store={props.store}>
      <Record {...props} />
    </SheetsRoot>
  );
}

export const recordDrawer = (props: RecordProps): DrawerSpec<RecordProps> => ({
  id: `sheets-record-${props.table}-${JSON.stringify(props.recordId)}`,
  title: `${props.table} record`,
  Component: RecordDrawer,
  props,
});
