import {it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {existsSync} from 'node:fs';
import {CompanyLogoMarquee,featuredCompanies} from '../src/ui/CompanyLogoMarquee.js';
it('keeps one accessible company list and one directory destination',()=>{
 const html=renderToStaticMarkup(<CompanyLogoMarquee/>);
 expect(html.match(/<ul /g)).toHaveLength(2);
 expect(html).toContain('<ul aria-hidden="true">');
 expect(html.match(/<a /g)).toHaveLength(1);
 expect(html).toContain('href="/companies"');
 expect(new Set(featuredCompanies).size).toBe(24);
 for(const name of featuredCompanies)expect(existsSync('public/marquee/'+name.toLowerCase()+'.svg')).toBe(true);
});
