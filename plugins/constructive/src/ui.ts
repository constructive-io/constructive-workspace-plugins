import type { CSSProperties } from 'react';

// The chrome's colors when it is installed; the page's own otherwise.
export const field: CSSProperties = {
  font: 'inherit',
  color: 'inherit',
  background: 'transparent',
  border: '1px solid var(--cw-border, currentColor)',
  borderRadius: 4,
  padding: '4px 8px',
  minWidth: 0,
};

export const button: CSSProperties = { ...field, cursor: 'pointer' };

export const muted: CSSProperties = { color: 'var(--cw-muted, inherit)' };

export const danger: CSSProperties = { color: 'var(--cw-danger, #c62828)' };

export const stack: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  maxWidth: 420,
};
