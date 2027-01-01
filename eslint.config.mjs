import base from '@constructive-io/eslint-config';

export default [
  ...base,
  // Prettier owns indentation here.
  { rules: { indent: 'off' } },
];
