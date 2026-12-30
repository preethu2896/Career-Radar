# CareerRadar product requirements

## F4 · Pricing presentation

Discovery, company browsing, filters, search and full job descriptions remain free. A signed-in free account can unlock application links for three different jobs in total. Reopening the same job consumes no extra unlock. The stored access function checks the user/job pair before incrementing usage. Company career links require paid access.

CareerRadar Pro is planned for individual job searches. It includes Free, unlimited application unlocks during an active pass, protected company career links and direct employer application destinations. No automation, bulk extraction, account sharing or bypassing security controls.

| Display region | Forever free | 7 days | 30 days | 90 days |
| --- | --- | --- | --- | --- |
| International | $0 | $3.99 | $9.99 | $19.99 |
| India | ₹0 | ₹99 | ₹299 | ₹599 |

One-time prices replace the old UI proposals of $1 daily, $2.50 weekly and $9 monthly. No daily, annual, lifetime paid or recurring plan. No automatic renewal. Display only standard dollar prices and default to 30 days. Keep the India amounts above for internal planning only. Verify Dodo Payments country-based pricing, currency support and eligibility rules during future integration. No conversion or location lookup. Existing server access uses paid_until and a disabled purchase gate. Enforce eligibility server-side before checkout.

### Future payment milestone · all pending

- [ ] Select provider, verify fees, international and Indian support, regional eligibility, taxes and settlement.
- [ ] Approve refund policy and implement refund and chargeback handling.
- [ ] Validate prices and eligibility server-side, verify webhooks and prevent duplicate payment processing.
- [ ] Activate entitlements, enforce expiration and application unlock limits, and prevent abuse.
- [ ] Perform hosted end-to-end payment testing before enabling purchases.
