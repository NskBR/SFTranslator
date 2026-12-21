import {it,expect} from 'vitest';
import {customBackground,isLightBackground,defaultVisual} from './visualSettings';
it('keeps white backgrounds bright at partial intensity and selects readable preview contrast',()=>{
 expect(isLightBackground(['#ffffff','#edf0f5'])).toBe(true);
 expect(isLightBackground(['#161a1e','#080e16'])).toBe(false);
 expect(customBackground({...defaultVisual.background,colors:['#ffffff'],intensity:75})).toContain('rgba(248,250,252,0.25)');
});
