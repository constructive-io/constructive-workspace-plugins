import { useMemo } from 'react';

import { useWorkspace } from '@constructive-workspace/core/react';

import { outline } from './outline.ts';

export default function Inspector() {
  const state = useWorkspace((current) => current);
  const lines = useMemo(() => outline(state), [state]);
  return (
    <div style={{ fontFamily: 'ui-monospace, monospace', fontSize: 12 }}>
      <p>
        frame {state.frameName ?? 'none'}, layout {state.layoutName ?? 'none'}
      </p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {lines.map((line) => (
          <li
            key={line.id}
            style={{
              paddingLeft: line.depth * 16,
              fontWeight: line.focused ? 700 : 400,
            }}
          >
            {line.id} <span style={{ opacity: 0.6 }}>{line.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
