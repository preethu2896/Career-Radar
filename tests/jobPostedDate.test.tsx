import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { jobPostedDate } from '../src/services/jobPostedDate.js';
import { JobsCard } from '../src/ui/JobsPage.js';
const now = Date.parse('2026-12-31T12:00:00Z');
it('uses only valid elapsed posted time with singular/plural labels', () => {
  expect(jobPostedDate('2026-12-31T11:40:00Z', now)).toBe('Posted today');
  expect(jobPostedDate('2026-12-31T11:00:00Z', now)).toBe('Posted 1 hour ago');
  expect(jobPostedDate('2026-12-31T10:00:00Z', now)).toBe('Posted 2 hours ago');
  expect(jobPostedDate('2026-12-30T12:00:00Z', now)).toBe('Posted 1 day ago');
  expect(jobPostedDate('2026-12-28T12:00:00Z', now)).toBe('Posted 3 days ago');
});
it('omits missing, invalid and future posted dates', () => {
  for (const value of [null, undefined, '', 'invalid', '2027-01-01']) expect(jobPostedDate(value, now)).toBeNull();
});
it('never substitutes checked time and retains it on the original record', () => {
  vi.spyOn(Date, 'now').mockReturnValue(now);
  const job = { id:'test', title:'Controlled role', company_name:'Controlled company', company_slug:'test', role_slug:'role', location:null, work_mode:null, employment_type:null, salary:null, published_at:null, last_checked_at:'2026-12-31T11:00:00Z' };
  const missing = renderToStaticMarkup(<JobsCard job={job as any}/>);
  expect(missing).not.toMatch(/Posted|Checked|<time/);
  const present = renderToStaticMarkup(<JobsCard job={{...job,published_at:'2026-12-28T12:00:00Z'} as any}/>);
  expect(present).toContain('Posted 3 days ago');
  expect(present).toContain('dateTime="2026-12-28T12:00:00Z"');
  expect(present).not.toContain('Checked');
  expect(job.last_checked_at).toBe('2026-12-31T11:00:00Z');
  vi.restoreAllMocks();
});
