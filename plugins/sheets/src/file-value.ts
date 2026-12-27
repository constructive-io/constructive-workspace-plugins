export type FileValue = {
  id?: string;
  url?: string;
  filename?: string;
  mime?: string;
};

// A file cell holds file metadata, or just the file's URL.
export const toFileValue = (value: unknown): FileValue =>
  typeof value === 'string'
    ? { url: value, filename: value }
    : (value as FileValue);
