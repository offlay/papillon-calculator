import test from 'node:test';
import assert from 'node:assert/strict';
import {storageSummary} from '../storage-usage.js';
test('Индикатор предупреждает при 80% и 95%, включая превышение',()=>{
 const summary=bytes=>storageSummary({bytes,referenceBytes:1e9});
 assert.equal(summary(0).percent,0);assert.equal(summary(0).severity,'normal');
 assert.equal(summary(799999999).severity,'normal');assert.equal(summary(8e8).severity,'warning');
 assert.equal(summary(95e7).severity,'critical');assert.equal(summary(12e8).bar,100);assert.equal(summary(12e8).percent,120);
 assert.throws(()=>storageSummary({bytes:0,referenceBytes:0}));assert.throws(()=>summary(undefined));
});
