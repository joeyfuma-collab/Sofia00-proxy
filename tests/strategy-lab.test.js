import test from "node:test";
import assert from "node:assert/strict";
import {runStrategyLab} from "../src/strategy-lab.js";
function sample(n=360){let p=60000;const a=[];for(let i=0;i<n;i++){const o=p;p+=Math.sin(i/5)*18+(i%70<35?3:-3);a.push({time:i,open:o,high:Math.max(o,p)+25,low:Math.min(o,p)-25,close:p,volume:100+(i%11)*5})}return a}
test("strategy research compares candidates across three walk-forward folds",()=>{const r=runStrategyLab(sample());assert.equal(r.candidates.length,5);assert.equal(r.sampleBars,360);assert.ok(r.candidates.every(x=>x.walkForward.folds.length===3));assert.ok(["RESEARCH_CANDIDATE","NO_VALIDATED_LEADER"].includes(r.status));assert.match(r.warning,/not proof/i)});
test("strategy research refuses a short history",()=>{const r=runStrategyLab(sample(100));assert.equal(r.status,"INSUFFICIENT_HISTORY");assert.equal(r.leader,null)});
