import assert from 'node:assert/strict';
import {plan,NAMES,COUNTS,datesFrom,dateISO,hijriDates,hijriKey,formatHijriFull,parseHijriDate,showHijriDate,shiftHijriMonth} from './web/core.mjs';
assert.equal(NAMES.length,114);assert.equal(COUNTS.reduce((a,b)=>a+b,0),6236);
assert.match(dateISO(),/^\d{4}-\d{2}-\d{2}$/);
const p={kind:'week',start:'2026-12-20',days:[0,2,4],review:[4],range:{s:77,from:1,to:20},pace:10};
assert.deepEqual(plan(p).map(x=>[x.date,x.type,x.spans[0].from,x.spans[0].to]),[['2026-12-20','حفظ',1,10],['2026-12-22','حفظ',11,20],['2026-12-24','مراجعة',1,20]]);
assert.equal(datesFrom('2026-12-10','month').at(-1).d,'2027-01-08');
assert.equal(hijriDates('h1448-07').length,30);
assert.deepEqual(hijriDates('h1448-08').slice(0,1),['2027-01-09']);
assert.equal(parseHijriDate('١٤٤٨-٠٧-٠١'),'2026-12-10');
assert.equal(parseHijriDate('١٤٤٨-٠٧-٣١'),'');
assert.equal(showHijriDate('2026-12-19'),'1448-07-10');
assert.equal(hijriKey('2026-12-19'),'h1448-07');
assert.match(formatHijriFull('2026-12-19'),/رجب ١٤٤٨ هـ/);
assert.equal(shiftHijriMonth('h1448-12',1),'h1449-01');
for(let m='h1356-01';m<='h1500-11';m=shiftHijriMonth(m,1)){
 const a=hijriDates(m),b=hijriDates(shiftHijriMonth(m,1));
 assert.ok(a.length===29||a.length===30,m);
 assert.equal(Date.parse(b[0])-Date.parse(a.at(-1)),86400000,m);
}
assert.throws(()=>plan({...p,pace:2}),/لا تكفي/);
assert.throws(()=>plan({...p,range:{s:77,from:1,to:41}}),/تحقق/);
assert.throws(()=>plan({...p,days:[4]}),/لا يوجد يوم/);
assert.equal(plan({...p,kind:'long',end:'2027-03-01',more:[{s:78,from:1,to:3}],pace:10}).filter(x=>x.type==='حفظ').length,3);
console.log('Umm al-Qura month boundaries and plan checks passed.');
