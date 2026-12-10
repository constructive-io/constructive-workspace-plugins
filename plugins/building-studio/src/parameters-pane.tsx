import { useState } from 'react';

import { Button } from '@constructive-io/ui/button';
import { Slider } from '@constructive-io/ui/slider';
import type { PaneProps } from '@constructive-workspace/core';
import { useFollowed, useWorkspace } from '@constructive-workspace/core/react';

import { PLAN_KIND, resetBuilding, setBuilding } from './commands.ts';
import { FollowBar, NoBuilding } from './follow-bar.tsx';
import {
  BUILDING_LIMITS,
  PLANS,
  ROOFS,
  normalizeBuilding,
  roofOf,
  type BuildingSpec,
} from './model.ts';
import { PLAN_LABELS } from './plan-labels.ts';

type NumericKey = keyof typeof BUILDING_LIMITS;

function ParameterSlider({
  name,
  label,
  suffix,
  value,
  onCommit,
}: {
  name: NumericKey;
  label: string;
  suffix?: string;
  value: number;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="font-medium">{label}</span>
        <span className="font-mono tabular-nums text-muted-foreground">
          {draft ?? value}
          {suffix}
        </span>
      </div>
      <Slider
        {...BUILDING_LIMITS[name]}
        aria-label={label}
        value={draft ?? value}
        onValueChange={(next) => setDraft(next as number)}
        onValueCommitted={(next) => {
          setDraft(null);
          onCommit(next as number);
        }}
        className="[&_[data-slot=slider-thumb]]:size-3.5 [&_[data-slot=slider-track]]:bg-border"
      />
    </div>
  );
}

function Parameters({
  id,
  building,
  store,
}: {
  id: string;
  building: BuildingSpec;
  store: PaneProps['store'];
}) {
  const canUndo = useWorkspace(() => store.canUndo());
  const canRedo = useWorkspace(() => store.canRedo());
  const edit = (patch: Partial<BuildingSpec>) =>
    store.run(setBuilding, { id, ...patch });
  const slider = (name: NumericKey, label: string, suffix?: string) => (
    <ParameterSlider
      name={name}
      label={label}
      suffix={suffix}
      value={building[name]}
      onCommit={(value) => edit({ [name]: value })}
    />
  );
  return (
    <>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        <fieldset className="space-y-2">
          <legend className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Footprint
          </legend>
          <div className="flex flex-wrap gap-1">
            {PLANS.map((plan) => (
              <Button
                key={plan}
                variant={plan === building.plan ? 'secondary' : 'outline'}
                size="xs"
                aria-pressed={plan === building.plan}
                onClick={() => edit({ plan })}
              >
                {PLAN_LABELS[plan]}
              </Button>
            ))}
          </div>
          {slider('width', 'Width', ' m')}
          {slider('depth', 'Depth', ' m')}
          {building.plan === 'lsystem' && (
            <div className="space-y-2 rounded-md border border-border bg-muted/50 p-2">
              {slider('growth', 'Growth')}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs text-muted-foreground">
                  Seed {building.seed}
                </span>
                <Button
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    edit({
                      seed:
                        (building.seed + 1) % (BUILDING_LIMITS.seed.max + 1),
                    })
                  }
                >
                  Grow another
                </Button>
              </div>
            </div>
          )}
        </fieldset>
        <fieldset className="space-y-2 border-t border-border pt-1">
          <legend className="pr-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Storeys
          </legend>
          {slider('floors', 'Floors')}
          {slider('floorHeight', 'Floor height', ' m')}
        </fieldset>
        <fieldset className="space-y-2 border-t border-border pt-1">
          <legend className="pr-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Glazing
          </legend>
          {slider('bay', 'Window spacing', ' m')}
          {slider('windowWidth', 'Window width', ' m')}
          {slider('windowHeight', 'Window height', ' m')}
        </fieldset>
        <fieldset className="space-y-2 border-t border-border pt-1">
          <legend className="pr-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            Roof
          </legend>
          <div className="flex gap-1">
            {ROOFS.map((roof) => (
              <Button
                key={roof}
                variant={roof === roofOf(building) ? 'secondary' : 'outline'}
                size="xs"
                className="capitalize"
                aria-pressed={roof === roofOf(building)}
                disabled={roof !== 'flat' && building.plan !== 'rectangle'}
                onClick={() => edit({ roof })}
              >
                {roof}
              </Button>
            ))}
          </div>
          {building.plan !== 'rectangle' && (
            <p className="text-xs text-muted-foreground">
              Pitched roofs require a rectangle.
            </p>
          )}
        </fieldset>
      </div>
      <div className="flex shrink-0 gap-2 border-t border-border bg-card px-3 py-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!canUndo}
          onClick={() => store.run('workspace.undo')}
        >
          Undo
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={!canRedo}
          onClick={() => store.run('workspace.redo')}
        >
          Redo
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          onClick={() => store.run(resetBuilding, { id })}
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
    <div className="flex min-h-0 flex-1 flex-col bg-background">
      <FollowBar pane={pane} store={store} leader={leader} />
      {leader?.kind === PLAN_KIND ? (
        <Parameters
          key={leader.id}
          id={leader.id}
          building={normalizeBuilding(leader.context)}
          store={store}
        />
      ) : (
        <NoBuilding />
      )}
    </div>
  );
}
