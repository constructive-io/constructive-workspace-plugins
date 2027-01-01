import { Button } from '@constructive-io/ui/button';
import { Input } from '@constructive-io/ui/input';
import {
  Popover,
  PopoverContent,
  popoverSurfaceClass,
  PopoverTrigger,
} from '@constructive-io/ui/popover';
import { useRef, useState } from 'react';

import {
  builtinDefinitions,
  definitionType,
  type NodeDefinition,
} from './definitions.ts';
import { paletteMime } from './editing.ts';

const categories: Record<string, string> = {
  const: 'Constants',
  math: 'Arithmetic',
  workspace: 'Workspace',
  core: 'Subnets & boundaries',
  asset: 'Saved types',
  compute: 'Compute',
};

export function NodePalette({
  definitions,
  anchor,
  onClose,
  onAdd,
}: {
  definitions: NodeDefinition[];
  anchor?: { x: number; y: number; align: 'start' | 'end' };
  onClose?: () => void;
  onAdd: (type: string, label: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const matches = new Map<string, NodeDefinition[]>();
  const catalog = new Map(
    [...builtinDefinitions, ...definitions].map((item) => [
      definitionType(item),
      item,
    ])
  );
  for (const item of catalog.values()) {
    const category = categories[item.category] ?? item.category;
    const text = [category, definitionType(item), item.label, item.description]
      .join(' ')
      .toLowerCase();
    if (
      !query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((part) => text.includes(part))
    )
      continue;
    const group = matches.get(category) ?? [];
    group.push(item);
    matches.set(category, group);
  }
  const add = (item: NodeDefinition) => {
    onAdd(definitionType(item), item.label ?? item.name);
    setOpen(false);
    setQuery('');
    onClose?.();
  };
  return (
    <Popover
      open={anchor ? true : open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setQuery('');
          onClose?.();
        }
      }}
    >
      {anchor ? (
        <PopoverTrigger
          aria-hidden
          tabIndex={-1}
          className="pointer-events-none fixed size-px opacity-0"
          style={{ left: anchor.x, top: anchor.y }}
        />
      ) : (
        <PopoverTrigger
          render={
            <Button size="xs" variant="outline" aria-label="Add a step" />
          }
        >
          + Add step
        </PopoverTrigger>
      )}
      <PopoverContent
        align={anchor?.align ?? 'end'}
        finalFocus={anchor ? false : undefined}
        initialFocus={search}
        aria-label="Node palette"
        className={`${popoverSurfaceClass} w-64 gap-1 p-2`}
      >
        <Input
          ref={search}
          size="sm"
          type="search"
          aria-label="Search node types"
          placeholder="Search node types…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            const first = matches.values().next().value?.[0];
            if (event.key !== 'Enter' || !first) return;
            event.preventDefault();
            add(first);
          }}
        />
        <div className="max-h-64 space-y-2 overflow-y-auto py-1">
          {[...matches].map(([category, entries]) => (
            <div key={category} role="group" aria-label={category}>
              <div className="px-2 py-1 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
                {category}
              </div>
              {entries.map((item) => {
                const type = definitionType(item);
                return (
                  <Button
                    key={type}
                    size="xs"
                    variant="ghost"
                    className="w-full justify-between gap-2"
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'copy';
                      event.dataTransfer.setData(paletteMime, type);
                    }}
                    onDragEnd={(event) => {
                      if (event.dataTransfer.dropEffect !== 'copy') return;
                      setOpen(false);
                      setQuery('');
                      onClose?.();
                    }}
                    onClick={() => add(item)}
                  >
                    <span className="min-w-0 truncate">
                      {item.label ?? item.name}
                    </span>
                    <span className="min-w-0 truncate font-mono text-2xs text-muted-foreground">
                      {type}
                    </span>
                  </Button>
                );
              })}
            </div>
          ))}
          {!matches.size && (
            <p className="px-2 py-1 text-xs text-muted-foreground">
              No matching node types.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
