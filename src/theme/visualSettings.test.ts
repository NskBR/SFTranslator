import {it,expect} from 'vitest';
import {normalizeVisual} from './visualSettings';
it('validates partial and hostile backups and keeps independent RGB configs',()=>{
 expect(normalizeVisual({scale:9,layout:'invalid',background:{colors:['bad']},font:'url(evil)'})).toMatchObject({layout:'left',scale:1.5,font:'system'});
 const v=normalizeVisual({rgb:{colors:['#000000','#ffffff'],duration:6},accentRgb:{colors:['#ff0000','#00ff00'],duration:36}});expect(v.rgb.duration).toBe(6);expect(v.accentRgb.duration).toBe(36);expect(normalizeVisual(null).layout).toBe('left');
});
