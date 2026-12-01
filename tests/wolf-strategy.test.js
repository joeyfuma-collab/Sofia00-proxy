import test from "node:test";
import assert from "node:assert/strict";
import {analyzeWolfWindow} from "../src/wolf-strategy.js";

function candles(count=360){
  const out=[];let price=60000;
  for(let i=0;i<count;i++){
    const drift=i<180?8:-3;
    const open=price;price+=drift+Math.sin(i/3)*18;
    out.push({time:Date.UTC(2026,0,1)+i*900000,open,high:Math.max(open,price)+35,low:Math.min(open,price)-35,close:price,volume:100+(i%7)*8});
  }
  return out;
}
const quote={price:61000,marketTime:new Date().toISOString(),receivedAt:new Date().toISOString()};

test("WOLF creates a complete BTC 15m analysis with specialist checks",()=>{
  const now=Date.UTC(2026,10,30,12,7,30),d=analyzeWolfWindow(candles(),quote,now);
  assert.equal(d.symbol,"BTC-USD");
  assert.equal(d.window.startMs,Date.UTC(2026,10,30,12,0));
  assert.equal(d.window.endMs,Date.UTC(2026,10,30,12,15));
  assert.equal(d.window.secondsRemaining,450);
  assert.equal(d.agents.length,9);
  assert.ok(Number.isFinite(d.indicators.rsi));
  assert.ok(d.indicators.fibonacci);
  assert.equal(d.contractExecution.available,false);
  assert.ok(["BUY UP","BUY DOWN","WAIT"].includes(d.marketSignal));
  assert.equal(d.action,"WAIT");
  assert.equal(d.tradeStatus,"WAIT");
  assert.equal(d.entryPlan.status,"WAIT");
  assert.ok(d.agents.some(a=>a.name==="SCALP TIMING"));
  assert.ok(d.agents.some(a=>a.name==="RISK CHECK"));
  assert.ok(d.agents.some(a=>a.name==="CHIEF STRATEGIST"));
  assert.ok(d.agents.some(a=>a.name==="ORDER FLOW SPECIALIST"));
  assert.ok(d.agents.some(a=>a.name==="VOLUME SPECIALIST"));
  assert.equal(d.exitPlan.status,"UNAVAILABLE");
});
test("stale or absent Coinbase quote blocks any directional setup",()=>{
  const now=Date.UTC(2026,10,30,12,7);
  const stale={price:61000,receivedAt:new Date(now-60000).toISOString()};
  const d=analyzeWolfWindow(candles(),stale,now);
  assert.equal(d.feedFresh,false);
  assert.equal(d.action,"WAIT");
  assert.equal(d.decision,"WAIT");
  assert.equal(d.marketSignal,"WAIT");
  assert.match(d.instructions,/out of date/i);
});
test("insufficient candle history is rejected",()=>{
  assert.throws(()=>analyzeWolfWindow(candles(50),quote),/at least 100/i);
});
test("quarter-hour window rolls exactly on boundary",()=>{
  const now=Date.UTC(2026,10,30,12,15,0),d=analyzeWolfWindow(candles(),quote,now);
  assert.equal(d.window.startMs,now);
  assert.equal(d.window.endMs,now+900000);
  assert.equal(d.window.secondsRemaining,900);
});

test("reference-only contract quotes never authorize a real-money entry",()=>{
  const now=Date.UTC(2026,10,30,12,7);
  const referenceOnly={available:false,referenceQuotesAvailable:true,coinbaseExecutableVerified:false,quotes:{yesAsk:0.5,yesBid:0.49,noAsk:0.51,noBid:0.5},fees:{calculationVerified:true,feeMultiplier:1},market:{ticker:"TEST"}};
  const d=analyzeWolfWindow(candles(),quote,now,referenceOnly,1,candles().slice(-60));
  assert.equal(d.marketSignal,"WAIT");
  assert.notEqual(d.entryPlan.status,"INDICATIVE_PLAN");
  assert.equal(d.contractExecution.coinbaseExecutableVerified,false);
});
