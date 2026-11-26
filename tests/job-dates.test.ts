import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarDays,formatJobDate,parseJobDate,shiftMonth,validJobDate} from '../frontend/src/modules/jobs/job-dates.js';

test('job dates use explicit day/month/year and a 24-hour time',()=>{
 assert.equal(parseJobDate('05/11/2026'),'2026-11-05');
 assert.equal(parseJobDate('15/11/2026 08:05',true),'2026-11-15T08:05');
 assert.equal(formatJobDate('2026-11-15T08:05',true),'15/11/2026 08:05');
 for(const value of ['31/11/2026','29/02/2026','00/01/2026','01/13/2026','2026-11-15'])assert.equal(parseJobDate(value),null);
 for(const value of ['15/11/2026 24:00','15/11/2026 12:60','15/11/2026'])assert.equal(parseJobDate(value,true),null);
 assert.equal(parseJobDate('29/02/2028'),'2028-02-29');
 assert.equal(validJobDate('2026-02-30T12:00',true),false);
 assert.equal(formatJobDate('15/11/',true),'15/11/');
});

test('calendar handles leap years, week alignment and year boundaries',()=>{
 const november=calendarDays('2026-11');
 assert.equal(november[0],'2026-11-01');
 assert.equal(november.at(-1),'2026-11-30');
 assert.equal(calendarDays('2028-02').filter(Boolean).length,29);
 assert.equal(calendarDays('2026-02').filter(Boolean).length,28);
 assert.equal(calendarDays('2026-12')[0],null);
 assert.equal(shiftMonth('2026-12',1),'2027-01');
 assert.equal(shiftMonth('2026-01',-1),'2025-12');
});
