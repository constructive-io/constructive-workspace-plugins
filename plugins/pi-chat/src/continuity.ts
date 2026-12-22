import type { PiChatSummary } from './model.ts';

export type PiPlacement =
  { kind: 'local' } | { kind: 'cloud' } | { kind: 'machine'; id: string };

export type PiExecutionTarget = {
  placement: PiPlacement;
  label: string;
  status: 'available' | 'offline' | 'unavailable';
};

export type PiChatMachinesSnapshot = {
  status: 'loading' | 'signed-out' | 'ready' | 'error';
  targets: readonly PiExecutionTarget[];
};

export interface PiChatMachinesService {
  getSnapshot(): PiChatMachinesSnapshot;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  createSession(placement: PiPlacement): Promise<PiChatSummary>;
}

export type PiChatSyncSnapshot = {
  status: 'signed-out' | 'ready' | 'syncing' | 'error';
  lastSyncedAt?: number;
};

export interface PiChatSyncService {
  getSnapshot(): PiChatSyncSnapshot;
  subscribe(listener: () => void): () => void;
  syncNow(): Promise<void>;
}
