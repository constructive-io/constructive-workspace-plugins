import { useState, type ReactNode } from 'react';

import { Button } from '@constructive-io/ui/button';
import { Slider } from '@constructive-io/ui/slider';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed } from '@constructive-workspace/core/react';
import { Shuffle } from 'lucide-react';

import { PLAN_KIND, resetCity, setCity } from './commands.ts';
import { FollowLine, NoCity } from './follow.tsx';
import { CITY_LIMITS, normalizeCity, summary, type CitySpec } from './model.ts';

type Name = keyof typeof CITY_LIMITS;

function Field({
  name,
  label,
  value,
  format = String,
  onCommit,
}: {
  name: Name;
  label: string;
  value: number;
  format?: (value: number) => string;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  return (
    <label className="grid gap-2.5">
      <span className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-foreground/80">{label}</span>
        <span className="font-mono text-xs tabular-nums text-muted-foreground">
          {format(draft ?? value)}
        </span>
      </span>
      <Slider
        {...CITY_LIMITS[name]}
        aria-label={label}
        value={draft ?? value}
        onValueChange={(next) => setDraft(next as number)}
        onValueCommitted={(next) => {
          setDraft(null);
          onCommit(next as number);
        }}
        className="[&_[data-slot=slider-thumb]]:size-3.5 [&_[data-slot=slider-thumb]]:shadow-sm [&_[data-slot=slider-track]]:h-1 [&_[data-slot=slider-track]]:bg-muted"
      />
    </label>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-4">
      <h3 className="text-2xs font-medium tracking-[0.14em] text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </section>
  );
}

const metres = (value: number) => `${value} m`;
const percent = (value: number) => `${Math.round(value * 100)}%`;
const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 0,
});

function Form({
  id,
  city,
  store,
}: {
  id: string;
  city: CitySpec;
  store: PaneProps['store'];
}) {
  const edit = (patch: Partial<CitySpec>) =>
    store.run(setCity, { id, ...patch });
  const field = (
    name: Name,
    label: string,
    format?: (value: number) => string
  ) => (
    <Field
      key={`${id}:${name}`}
      name={name}
      label={label}
      value={city[name]}
      format={format}
      onCommit={(value) => edit({ [name]: value })}
    />
  );
  const s = summary(city);
  return (
    <>
      <div className="grid min-h-0 flex-1 content-start gap-7 overflow-y-auto px-5 pt-3 pb-4">
        <dl className="grid grid-cols-3 gap-3">
          {[
            ['Buildings', String(s.buildings), ''],
            ['Tallest', String(s.tallest), 'fl'],
            ['Floor area', compact.format(s.floorArea), 'm²'],
          ].map(([term, value, unit]) => (
            <div key={term} className="grid min-w-0 gap-0.5">
              <dt className="truncate text-2xs text-muted-foreground">
                {term}
              </dt>
              <dd className="truncate text-lg font-light tracking-tight tabular-nums">
                {value}
                {unit && (
                  <span className="ml-0.5 text-xs text-muted-foreground">
                    {unit}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <Group title="Streets">
          {field('blocks', 'Blocks per side')}
          {field('blockSize', 'Block size', metres)}
          {field('streetWidth', 'Street width', metres)}
        </Group>
        <Group title="Skyline">
          {field('maxFloors', 'Tallest tower', (v) => `${v} floors`)}
          {field('sprawl', 'Spread', (v) => v.toFixed(2))}
        </Group>
        <Group title="Lots">
          {field('lots', 'Lots per side')}
          {field('coverage', 'Coverage', percent)}
          {field('parks', 'Parks', percent)}
        </Group>
      </div>
      <div className="flex shrink-0 items-center gap-1 px-5 pt-1 pb-3">
        <Button
          size="sm"
          variant="ghost"
          className="-ml-2.5 text-muted-foreground"
          onClick={() =>
            edit({ seed: (city.seed + 1) % (CITY_LIMITS.seed.max + 1) })
          }
        >
          <Shuffle />
          Shuffle
          <span className="font-mono text-xs tabular-nums opacity-60">
            {city.seed}
          </span>
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto text-muted-foreground"
          onClick={() => store.run(resetCity, { id })}
        >
          Reset
        </Button>
      </div>
    </>
  );
}

export default function ParametersPane({ pane, store }: PaneProps) {
  const { leader } = useFollowed(pane.id);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <FollowLine
        pane={pane}
        store={store}
        leader={leader}
        className="px-5 pt-4 pb-2"
      />
      {leader?.kind === PLAN_KIND ? (
        <Form
          id={leader.id}
          city={normalizeCity(leader.context)}
          store={store}
        />
      ) : (
        <NoCity />
      )}
    </div>
  );
}
