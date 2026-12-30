import {afterEach,expect,it,vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {InformationPage} from '../src/ui/InformationPages.js';
import {LegalPage} from '../src/ui/LegalPages.js';
import {PublicFooter,publicFooterLinks} from '../src/ui/PublicFooter.js';
import {helpGroups} from '../src/content/helpContent.js';
afterEach(()=>vi.unstubAllEnvs());
it('keeps Contact useful while showing an intentional non-clickable email placeholder',()=>{vi.stubEnv('VITE_SUPPORT_EMAIL','private-address@example.com');const html=renderToStaticMarkup(<InformationPage kind="contact"/>);expect(html).toContain('place email here');expect(html).toContain('Email support is not available yet');expect(html).not.toContain('mailto:');expect(html).not.toContain('private-address');expect(html).toContain('href="/settings"');expect(html).toContain('India');});
it('provides an actual About page with worldwide coverage and the existing application workflow',()=>{const html=renderToStaticMarkup(<InformationPage kind="about"/>);expect(html).toContain('About CareerRadar.');expect(html).toContain('Jobs across countries');expect(html).toContain('employer’s own career portal');expect(html).not.toContain('class="hero"');expect(html).not.toContain('testimonials');});
it('keeps FAQ anchors unique and explains free unlocks, required onboarding resumes and unavailable features',()=>{const ids=helpGroups.flatMap(group=>[group.id,...group.questions.map(question=>question.id)]);expect(new Set(ids).size).toBe(ids.length);const html=renderToStaticMarkup(<InformationPage kind="help"/>);expect(html).toContain('three different jobs');expect(html).toContain('Reopening an already unlocked role');expect(html).toContain('New accounts must save a private PDF résumé');expect(html).toContain('does not create a job alert');expect(html).toContain('not enabled');});
it('describes current deletion, storage and browser-history behaviour without the obsolete onboarding claims',()=>{const html=renderToStaticMarkup(<LegalPage kind="privacy"/>);expect(html).toContain('Delete account in Settings');expect(html).toContain('opaque sign-in identifier');expect(html).toContain('Browser search history must be cleared separately');expect(html).toContain('Supabase stores private account information');expect(html).toContain('Turso holds the public jobs');expect(html).toContain('Google Fonts');expect(html).not.toContain('manual CV review');expect(html).not.toContain('self-service account-deletion flow is not currently available');});
it('does not invent a checkout, renewal or refund promise before paid purchases exist',()=>{for(const page of[<InformationPage kind="refund"/>,<LegalPage kind="terms"/>]){const html=renderToStaticMarkup(page);expect(html).toMatch(/not collecting|not enabled/);expect(html).not.toMatch(/7.day refund|30.day money.back|automatic renewal is enabled/i);expect(html).toContain('place email here');}});
it('makes support and policy destinations available in one shared footer',()=>{expect(new Set(publicFooterLinks.map(([href])=>href)).size).toBe(publicFooterLinks.length);const html=renderToStaticMarkup(<PublicFooter/>);for(const path of['/about','/help','/contact','/privacy','/terms','/refund-policy'])expect(html).toContain('href="'+path+'"');expect(html).not.toContain('href="#"');});

it("provides four footer groups with static original mascots and supported links", () => {
  const html = renderToStaticMarkup(<PublicFooter landing />);
  expect(html.match(/<nav /g)).toHaveLength(4);
  expect(html).toContain('<details class="footer-motion"><summary>Accessibility</summary>');
  expect(html).toContain("Find the signal behind the opportunity.");
  expect(html).toContain(new Date().getFullYear() + " CareerRadar.");
  expect(html).toContain('/hero/logo.png');
  expect(html).not.toMatch(/<canvas|href="\/refer"/);
  for (const name of ["Stack", "Mark", "Glide"])
    expect(html).toContain("/hero/m" + name + ".webp");
  for (const link of ["/jobs", "/companies", "/pricing", "/#how-it-works", "/about#what-we-do"])
    expect(html).toContain('href="' + link + '"');
});
