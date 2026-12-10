export const toneOf = (floors: number) =>
  floors <= 6 ? 'low' : floors <= 18 ? 'mid' : 'tall';
