import {ema,rsi} from "./engine.js";

const round=(n,d=2)=>Number(n.toFixed(d));
function pivots(candles,span=2){
  const highs=[],lows=[];
  for(let i=span;i<candles.length-span;i++){
    const c=candles[i],left=candles.slice(i-span,i),right=candles.slice(i+1,i+span+1);
    if(left.every(x=>c.high>x.high)&&right.every(x=>c.high>x.high))highs.push({index:i,price:c.high});
    if(left.every(x=>c.low<x.low)&&right.every(x=>c.low<x.low))lows.push({index:i,price:c.low});
  }
  return {highs,lows};
}
function structure(p){
  const h=p.highs.slice(-2),l=p.lows.slice(-2);
  if(h.length<2||l.length<2)return {label:"INSUFFICIENT SWINGS",higherHighs:null,higherLows:null,lowerHighs:null,lowerLows:null};
  const higherHighs=h[1].price>h[0].price,higherLows=l[1].price>l[0].price,lowerHighs=h[1].price<h[0].price,lowerLows=l[1].price<l[0].price;
  return {label:higherHighs&&higherLows?"HIGHER HIGHS / HIGHER LOWS":lowerHighs&&lowerLows?"LOWER HIGHS / LOWER LOWS":"MIXED / RANGE",higherHighs,higherLows,lowerHighs,lowerLows};
}
function macd(values){const a=ema(values,12),b=ema(values,26),line=a.map((v,i)=>v-b[i]),sig=ema(line.slice(25),9);const signal=sig.at(-1)??0;return {line:round(line.at(-1)),signal:round(signal),histogram:round(line.at(-1)-signal),trend:line.at(-1)>signal?"BULLISH":"BEARISH"}}
function atr(candles,n=14){const s=candles.slice(-(n+1));const tr=s.slice(1).map((c,i)=>Math.max(c.high-c.low,Math.abs(c.high-s[i].close),Math.abs(c.low-s[i].close)));return tr.reduce((a,b)=>a+b,0)/(tr.length||1)}
export function analyzeWolfWindow(candles,quote,now=Date.now(),contract=null){
  if(!Array.isArray(candles)||candles.length<100)throw Error("WOLF needs at least 100 completed Coinbase 15-minute candles.");
  const closes=candles.map(c=>Number(c.close)),last=candles.at(-1),fast=ema(closes,9),slow=ema(closes,21),r=rsi(closes,14),m=macd(closes),p=pivots(candles.slice(-160)),s=structure(p);
  const recent=candles.slice(-21,-1),avgVol=recent.reduce((a,c)=>a+(c.volume||0),0)/(recent.length||1),volRatio=avgVol?(last.volume||0)/avgVol:0;
  const swingHigh=Math.max(...candles.slice(-96).map(c=>c.high)),swingLow=Math.min(...candles.slice(-96).map(c=>c.low)),range=swingHigh-swingLow;
  const fib=range>0?{zero:swingHigh,236:swingHigh-range*.236,382:swingHigh-range*.382,500:swingHigh-range*.5,618:swingHigh-range*.618,786:swingHigh-range*.786,one:swingLow}:null;
  const trend=fast.at(-1)>slow.at(-1)?"BULLISH":fast.at(-1)<slow.at(-1)?"BEARISH":"NEUTRAL";
  const structureBull=s.label==="HIGHER HIGHS / HIGHER LOWS",structureBear=s.label==="LOWER HIGHS / LOWER LOWS";
  const trendBull=trend==="BULLISH"&&m.trend==="BULLISH",trendBear=trend==="BEARISH"&&m.trend==="BEARISH";
  const rsiOk=r>=38&&r<=72,volOk=volRatio>=1.0;
  const higher=trendBull&&rsiOk&&!structureBear,lower=trendBear&&rsiOk&&!structureBull;
  const alignment=higher?"BULLISH":lower?"BEARISH":"MIXED";
  const reasons=[];
  if(!trendBull&&!trendBear)reasons.push("EMA 9/21 and MACD are not aligned");
  if(!rsiOk)reasons.push("RSI is outside the 38–72 momentum range");
  if(structureBear&&trendBull)reasons.push("swing structure is bearish against the bullish trend");
  if(structureBull&&trendBear)reasons.push("swing structure is bullish against the bearish trend");
  if(!volOk)reasons.push("latest completed candle volume is below its 20-candle average");
  const currentStart=Math.floor(now/900000)*900000,currentEnd=currentStart+900000;
  const quoteAge=quote.receivedAt?Math.max(0,now-new Date(quote.receivedAt).getTime()):Infinity;
  const fresh=Number.isFinite(Number(quote.price))&&quoteAge<30000;
  const directional=(higher||lower);
  const direction=directional?(higher?"UP":"DOWN"):"NEUTRAL";
  const marketSignal=!fresh?"WAIT":higher?"BUY UP":lower?"BUY DOWN":"WAIT";
  // Directional market analysis is separate from permission to risk money.
  // Real entry/exit/ROI instructions require verified executable contract quotes and fees.
  const executionVerified=contract?.available===true&&contract?.coinbaseExecutableVerified===true&&contract?.referenceQuotesAvailable===true;
  const decision="WAIT";
  const agents=[
    {name:"TREND",stance:trend,detail:"EMA 9 "+round(fast.at(-1))+" vs EMA 21 "+round(slow.at(-1))+" on completed 15m candles."},
    {name:"FIBONACCI",stance:fib?"LEVELS MAPPED":"UNAVAILABLE",detail:fib?"Recent 24h swing retracement levels: 38.2% "+round(fib[382])+" · 50% "+round(fib[500])+" · 61.8% "+round(fib[618])+".":"Not enough range data."},
    {name:"MOMENTUM",stance:m.trend+" · RSI "+round(r,1),detail:"MACD histogram "+m.histogram+"; RSI checks avoid chasing extremes."},
    {name:"STRUCTURE",stance:s.label,detail:"Recent confirmed swing highs/lows; volume "+round(volRatio,2)+"x its previous 20-candle average."},
    {name:"SCALP / RISK",stance:"DISABLED — NO LIVE CONTRACT QUOTE",detail:"WOLF cannot calculate contract mark-to-market, multiplier, fees or a profitable scalp exit without the actual contract bid/ask stream."}
  ];
  return {symbol:"BTC-USD",action:decision,marketSignal,tradeStatus:executionVerified?"CHECKING_ENTRY_PRICE":"BLOCKED — CONTRACT EXECUTION NOT VERIFIED",marketBias:direction,spotPrice:Number(quote.price),quoteAsOf:quote.marketTime||quote.receivedAt,quoteReceivedAt:quote.receivedAt,quoteAgeMs:quoteAge,feedFresh:fresh,source:"COINBASE EXCHANGE PUBLIC REST",generatedAt:new Date(now).toISOString(),window:{start:new Date(currentStart).toISOString(),end:new Date(currentEnd).toISOString(),startMs:currentStart,endMs:currentEnd,secondsRemaining:Math.max(0,Math.ceil((currentEnd-now)/1000))},decision,directionBias:direction,marketAlignment:alignment,indicators:{rsi:round(r,1),ema9:round(fast.at(-1)),ema21:round(slow.at(-1)),macd:m,atr15m:round(atr(candles)),volumeRatio:round(volRatio,2),structure:s,fibonacci:fib,support:round(Math.min(...candles.slice(-32).map(c=>c.low))),resistance:round(Math.max(...candles.slice(-32).map(c=>c.high)))},agents,contractExecution:{available:executionVerified,source:contract?.source||"KALSHI PUBLIC REST",referenceQuotesAvailable:contract?.referenceQuotesAvailable===true,coinbaseExecutableVerified:false,reason:contract?.reason||"Live Kalshi contract quotes are not available.",market:contract?.market||null,quotes:contract?.quotes||null,settlement:contract?.settlement||null,fees:contract?.fees||null},entryPlan:{status:executionVerified?"AWAITING_PRICE_CHECK":"UNAVAILABLE",plannedExitAt:new Date(currentEnd).toISOString(),note:"A timed exit and ROI target require the actual contract entry ask, live exit bid, fees and settlement rules."},
    exitPlan:{status:"UNAVAILABLE",targetExitAt:null,targetRoiPercent:null,stopLossRoiPercent:null,reason:"No verified executable contract bid/ask and fee schedule."},
    instructions:!fresh?"WAIT — Coinbase quote is stale.":!directional?"WAIT — trend and momentum are not aligned. "+(reasons.slice(0,2).join("; ")||"Market conditions are mixed")+".":(higher?"Directional signal: BUY UP.":"Directional signal: BUY DOWN.")+" Do not place the contract yet. The contract execution feed and fee calculation are not verified, so WOLF cannot responsibly give an entry price, exit time or ROI target." ,analysisReasons:reasons,candles:candles.slice(-100),latestClosedCandle:last.time,disclaimer:"Rule-based technical checks, not calibrated probabilities or guaranteed predictions. Manual execution only; no orders are placed."};
}
