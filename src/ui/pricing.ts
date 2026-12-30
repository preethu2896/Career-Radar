// Display only. Future checkout must validate the price server-side.
export const passes = [7, 30, 90] as const;
export type Duration = (typeof passes)[number];
export const prices = {
  0: 0,
  7: 399,
  30: 999,
  90: 1999,
} as const satisfies Record<0 | Duration, number>;

export function formatPrice(days: Duration | 0) {
  const cents = prices[days];
  return "$" + (cents / 100).toFixed(cents % 100 ? 2 : 0);
}
