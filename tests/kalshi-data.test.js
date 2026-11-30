import test from "node:test";
import assert from "node:assert/strict";
import {deriveBinaryQuotes,matchesCurrent15mWindow,feeFor} from "../src/kalshi-data.js";

test("Kalshi binary order book converts opposite-side bids into asks",()=>{
  const q=deriveBinaryQuotes({yes_dollars:[["0.21","4"],["0.35","8"]],no_dollars:[["0.42","6"],["0.47","3"]]});
  assert.equal(q.yesBid,0.35);
  assert.equal(q.yesAsk,0.53);
  assert.equal(q.noBid,0.47);
  assert.equal(q.noAsk,0.65);
  assert.equal(q.yesAskSize,3);
  assert.equal(q.noAskSize,8);
});
test("missing order-book side does not invent a quote",()=>{
  const q=deriveBinaryQuotes({yes_dollars:[],no_dollars:[["0.4","2"]]});
  assert.equal(q.yesBid,null);
  assert.equal(q.yesAsk,0.6);
  assert.equal(q.noAsk,null);
});
test("only the exact active UTC 15-minute window matches",()=>{
  const now=Date.UTC(2026,10,30,12,7,0);
  assert.equal(matchesCurrent15mWindow({open_time:"2026-11-30T12:00:00.000Z",close_time:"2026-11-30T12:15:00.000Z"},now),true);
  assert.equal(matchesCurrent15mWindow({open_time:"2026-11-30T11:45:00.000Z",close_time:"2026-11-30T12:00:00.000Z"},now),false);
});

test("published quadratic taker fee estimate rounds up to cents",()=>{
  assert.equal(feeFor(0.5,1,1,"taker"),0.0175);
  assert.equal(feeFor(0.5,1,1,"maker"),0.0044);
});
