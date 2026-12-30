// Display only. A future checkout must independently validate region and price.
export const passes = [7, 30, 90] as const;
export type Duration = (typeof passes)[number];
export type Region = "USD" | "INR";
export const prices = {
  USD: { 0: 0, 7: 399, 30: 999, 90: 1999 },
  INR: { 0: 0, 7: 9900, 30: 29900, 90: 59900 },
} as const satisfies Record<Region, Record<0 | Duration, number>>;
export function formatPrice(region: Region, days: Duration | 0) {
  const minor = prices[region][days];
  return (
    (region === "USD" ? "$" : "₹") + (minor / 100).toFixed(minor % 100 ? 2 : 0)
  );
}
