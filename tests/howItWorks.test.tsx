import {it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {CareerWalkthrough} from '../src/ui/walkthrough/CareerWalkthrough.js';
it('exposes the real journey and direct jobs link without animation',()=>{
 const html=renderToStaticMarkup(<CareerWalkthrough/>);
 expect(html.match(/id="how-it-works"/g)).toHaveLength(1);
 expect(html).toMatch(/Discover\..*Review\..*Apply\..*Unlock application links.*href="\/jobs"/);
 expect(html.match(/aria-hidden="true"/g)?.length).toBeGreaterThanOrEqual(3);
});
