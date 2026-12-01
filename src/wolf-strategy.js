import {ema,rsi} from "./engine.js";
import {feeFor} from "./kalshi-data.js";
const round=(n,d=2)=>Number(n.toFixed(d));
function pivots(candles,span=2){const highs=[],lows=[];for(let i=span;i<candles.length-span;i++){const c=candles[i],left=candles.slice(i-span,i),right=candles.slice(i+1,i+span+1);if(left.every(x=>c.high>x.high)&&right.every(x=>c.high>x.high))highs.push({index:i,price:c.high});if(left.every(x=>c.low<x.low)&&right.every(x=>c.low<x.low))lows.push({index:i,price:c.low});}return{highs,lows};}
function structure(p){const h=p.highs.slice(-2),l=p.lows.slice(-2);if(h.length<2||l.length<2)return{label:"NOT CLEAR YET",higherHighs:null,higherLows:null,lowerHighs:null,lowerLows:null};const hh=h[1].price>h[0].price,hl=l[1].price>l[0].price,lh=h[1].price<h[0].price,ll=l[1].price<l[0].price;return{label:hh&&hl?"MOVING UP":lh&&ll?"MOVING DOWN":"MIXED",higherHighs:hh,higherLows:hl,lowerHighs:lh,lowerLows:ll};}
function macd(values){const a=ema(values,12),b=ema(values,26),line=a.map((v,i)=>v-b[i]),sig=ema(line.slice(25),9),signal=sig.at(-1)??0;return{line:round(line.at(-1)),signal:round(signal),histogram:round(line.at(-1)-signal),trend:line.at(-1)>signal?"UP":"DOWN"};}
function atr(candles,n=14){const s=candles.slice(-(n+1)),tr=s.slice(1).map((c,i)=>Math.max(c.high-c.low,Math.abs(c.high-s[i].close),Math.abs(c.low-s[i].close)));return tr.reduce((a,b)=>a+b,0)/(tr.length||1);}
function fee(price,qty,mult){return feeFor(price,qty,mult,"taker");}
function netRoi(entry,exit,qty,mult,cost){const exitFee=fee(exit,qty,mult);return exitFee===null?null:((qty*exit-exitFee-cost)/cost)*100;}
function makePlan(side,contract,budget,closeMs,now){
 const q=contract?.quotes,ask=side==="UP"?q?.yesAsk:q?.noAsk,bid=side==="UP"?q?.yesBid:q?.noBid,mult=contract?.fees?.feeMultiplier;
 if(!contract?.available||contract?.coinbaseExecutableVerified!==true||!contract?.referenceQuotesAvailable||!contract?.fees?.calculationVerified||!Number.isFinite(ask)||!Number.isFinite(bid)||!Number.isFinite(mult)||ask<=0||ask>=1||bid<=0||bid>=1||bid>ask||!Number.isFinite(budget)||budget<1)return{status:"UNAVAILABLE",reason:"WOLF needs a verified live contract quote and fee formula before estimating an entry."};
 let qty=0,cost=0,entryFee=0;
 for(let cents=1;cents<=Math.floor(budget*100);cents++){const candidate=cents/100,cf=fee(ask,candidate,mult),total=candidate*ask+cf;if(cf!==null&&total<=budget+1e-9){qty=candidate;cost=total;entryFee=cf}else if(total>budget)break;}
 if(!qty)return{status:"NO_TRADE",reason:"Your budget is too small to cover even the smallest quoted contract and estimated fee."};
 const targetRoi=20,stopRoi=-20;
 function solve(target,low,high,wantAbove){let answer=null;for(let i=0;i<45;i++){const mid=(low+high)/2,roi=netRoi(ask,mid,qty,mult,cost);if(roi===null)break;if(wantAbove){if(roi>=target){answer=mid;high=mid}else low=mid}else{if(roi<=target){answer=mid;low=mid}else high=mid;}}return answer===null?null:round(answer,4);}
 const targetPrice=solve(targetRoi,ask,1,true),stopPrice=solve(stopRoi,0,bid,false);
 const deadline=Math.max(now,closeMs-60000);
 return{status:targetPrice!==null&&stopPrice!==null?"INDICATIVE_PLAN":"NO_TRADE",side,contractTicker:contract.market.ticker,referenceOnly:true,budget:round(budget),entryAsk:ask,estimatedContracts:qty,estimatedEntryFee:entryFee,estimatedTotalCost:round(cost,2),targetRoiPercent:targetRoi,estimatedTargetExitBid:targetPrice,estimatedTargetProfit:targetPrice===null?null:round(cost*targetRoi/100,2),stopLossRoiPercent:stopRoi,estimatedStopExitBid:stopPrice,latestExitTime:new Date(deadline).toISOString(),exitRule:"Sell earlier if the target or stop price is reached. If neither is reached, do not hold into the final settlement minute; review and exit before the deadline.",estimatedSellFeeAtTarget:targetPrice===null?null:fee(targetPrice,qty,mult),feeNote:"Estimated with Kalshi's published series fee formula. Coinbase's order preview is the final fee and execution check.",reason:"Indicative plan only: public Kalshi prices are not a confirmed Coinbase fill price."};
}
export function analyzeWolfWindow(candles,quote,now=Date.now(),contract=null,budget=1,microCandles=[],agentPerformance={},marketFlow={}){
 if(!Array.isArray(candles)||candles.length<100)throw Error("WOLF needs at least 100 completed Coinbase 15-minute candles.");
 const closes=candles.map(c=>Number(c.close)),last=candles.at(-1),fast=ema(closes,9),slow=ema(closes,21),r=rsi(closes,14),m=macd(closes),p=pivots(candles.slice(-160)),s=structure(p);
 const recent=candles.slice(-21,-1),avgVol=recent.reduce((a,c)=>a+(c.volume||0),0)/(recent.length||1),volRatio=avgVol?(last.volume||0)/avgVol:0;
 const swingHigh=Math.max(...candles.slice(-96).map(c=>c.high)),swingLow=Math.min(...candles.slice(-96).map(c=>c.low)),range=swingHigh-swingLow;
 const fib=range>0?{zero:swingHigh,236:swingHigh-range*.236,382:swingHigh-range*.382,500:swingHigh-range*.5,618:swingHigh-range*.618,786:swingHigh-range*.786,one:swingLow}:null;
 const trend=fast.at(-1)>slow.at(-1)?"UP":fast.at(-1)<slow.at(-1)?"DOWN":"FLAT";
 const trendUp=trend==="UP"&&m.trend==="UP",trendDown=trend==="DOWN"&&m.trend==="DOWN",rsiOk=r>=38&&r<=72;
 const trendState=trendUp?{label:"UPTREND",direction:"UP",detail:"EMA 9 is above EMA 21 and MACD momentum agrees."}:trendDown?{label:"DOWNTREND",direction:"DOWN",detail:"EMA 9 is below EMA 21 and MACD momentum agrees."}:{label:trend==="UP"?"LEANING UP":trend==="DOWN"?"LEANING DOWN":"SIDEWAYS / MIXED",direction:trend,detail:"The trend indicators are not fully aligned; direction is tentative."};
 const higher=trendUp&&rsiOk&&s.label!=="MOVING DOWN",lower=trendDown&&rsiOk&&s.label!=="MOVING UP";
 const outlookDirection=trendUp?"UP":trendDown?"DOWN":trend==="UP"?"UP":trend==="DOWN"?"DOWN":"NEUTRAL";
 const directionalOutlook={direction:outlookDirection,label:outlookDirection==="UP"?"BULLISH OUTLOOK":outlookDirection==="DOWN"?"BEARISH OUTLOOK":"NO CLEAR DIRECTION",strength:trendUp||trendDown?"ALIGNED":outlookDirection==="NEUTRAL"?"UNCLEAR":"TENTATIVE",detail:trendUp?"The short and slower averages point up, and momentum agrees.":trendDown?"The short and slower averages point down, and momentum agrees.":outlookDirection==="UP"?"Averages lean upward, but momentum has not confirmed.":outlookDirection==="DOWN"?"Averages lean downward, but momentum has not confirmed.":"The indicators are mixed; WOLF does not have a clear directional lean."};
 const currentStart=Math.floor(now/900000)*900000,currentEnd=currentStart+900000;
 const quoteAge=quote?.receivedAt?Math.max(0,now-new Date(quote.receivedAt).getTime()):Infinity;
 const fresh=Number.isFinite(Number(quote?.price))&&quoteAge<30000;
 const microCloses=Array.isArray(microCandles)?microCandles.map(x=>Number(x.close)).filter(Number.isFinite):[];
 const microFast=microCloses.length>=21?ema(microCloses,9).at(-1):null,microSlow=microCloses.length>=21?ema(microCloses,21).at(-1):null;
 const microDirection=microFast===null?"UNKNOWN":microFast>microSlow?"UP":microFast<microSlow?"DOWN":"FLAT";
 const microUp=microDirection==="UP",microDown=microDirection==="DOWN";
 const flowUsable=marketFlow?.available===true&&Number.isFinite(marketFlow.buyPercent)&&Number(marketFlow.recentTradeCount)>=20;
 const flowDirection=!flowUsable?"NEUTRAL":marketFlow.buyPercent>=55?"UP":marketFlow.buyPercent<=45?"DOWN":"NEUTRAL";
 const candleDirection=last.close>last.open?"UP":last.close<last.open?"DOWN":"NEUTRAL",volumeVote=volRatio>=1.15?candleDirection:"NEUTRAL";
 const consensusAgents=[
  {name:"TREND",vote:trend==="UP"?"UP":trend==="DOWN"?"DOWN":"NEUTRAL",reason:"EMA 9 versus EMA 21"},
  {name:"MOMENTUM",vote:m.trend,reason:"MACD momentum"},
  {name:"STRUCTURE",vote:s.label==="MOVING UP"?"UP":s.label==="MOVING DOWN"?"DOWN":"NEUTRAL",reason:"Confirmed swing highs and lows"},
  {name:"RSI",vote:r>=52&&r<=72?"UP":r<=48&&r>=28?"DOWN":"NEUTRAL",reason:"RSI pressure"},
  {name:"VOLUME",vote:volumeVote,reason:"15-minute candle direction with relative volume "+round(volRatio,2)+"x"},
  {name:"ORDER FLOW",vote:flowDirection,reason:flowUsable?"Taker flow: "+round(marketFlow.buyPercent,1)+"% buyers / "+round(marketFlow.sellPercent,1)+"% sellers":"Last-60-second tape unavailable or too thin"},
  {name:"1-MINUTE",vote:microDirection==="UP"?"UP":microDirection==="DOWN"?"DOWN":"NEUTRAL",reason:"One-minute EMA confirmation"}
 ];
 const upVotes=consensusAgents.filter(a=>a.vote==="UP").length,downVotes=consensusAgents.filter(a=>a.vote==="DOWN").length;
 for(const agent of consensusAgents){const perf=agentPerformance[agent.name];agent.sampleCount=perf?.samples||0;agent.historicalAccuracy=perf?.accuracy??null;agent.weight=agent.sampleCount>=30?round(Math.min(1.15,Math.max(.85,.85+agent.historicalAccuracy*.3)),2):1;}
 const upWeight=consensusAgents.filter(a=>a.vote==="UP").reduce((s,a)=>s+a.weight,0),downWeight=consensusAgents.filter(a=>a.vote==="DOWN").reduce((s,a)=>s+a.weight,0);
 const consensusDirection=upVotes>=5&&upWeight>=downWeight*1.15?"UP":downVotes>=5&&downWeight>=upWeight*1.15?"DOWN":"NEUTRAL",consensusCount=Math.max(upVotes,downVotes);
 Object.assign(directionalOutlook,{direction:consensusDirection,label:consensusDirection==="UP"?"BULLISH OUTLOOK":consensusDirection==="DOWN"?"BEARISH OUTLOOK":"NO CLEAR DIRECTION",strength:consensusDirection==="NEUTRAL"?"NO CONSENSUS":consensusCount+"/7 AGREE",detail:consensusDirection==="UP"?"At least five of seven specialists agree Bitcoin is leaning upward.":consensusDirection==="DOWN"?"At least five of seven specialists agree Bitcoin is leaning downward.":"The seven specialists are split; fewer than five agree."});
 const consensusLabel=consensusDirection==="UP"?"BULLISH CONSENSUS":consensusDirection==="DOWN"?"BEARISH CONSENSUS":"NO CONSENSUS";
 const atrNow=atr(candles),spot=Number(quote?.price);
 const predictionSetup=fresh&&consensusDirection!=="NEUTRAL"&&Number.isFinite(atrNow)&&atrNow>0?{
  status:"PREDICTION SETUP",side:consensusDirection,entryTime:new Date(now).toISOString(),entryBtcPrice:round(spot,2),
  targetBtcPrice:round(spot+(consensusDirection==="UP"?1:-1)*atrNow*.8,2),
  invalidationBtcPrice:round(spot+(consensusDirection==="UP"?-1:1)*atrNow*.6,2),
  reviewBy:new Date(currentEnd-60000).toISOString(),votes:consensusCount,totalAgents:7,
  explanation:"At least five of seven specialist checks agree on this direction.",
  roiAvailable:false,roiNote:"BTC price forecast only. Contract ROI requires verified executable contract prices and fees."
 }:null;
 const directionalSignal=!fresh?"WAIT":consensusDirection==="UP"?"BUY UP":consensusDirection==="DOWN"?"BUY DOWN":"WAIT";
 const direction=consensusDirection;
 const reasons=[];
 if(!trendUp&&!trendDown)reasons.push("The short trend and momentum do not agree yet.");
 if(!rsiOk)reasons.push("Bitcoin has moved too far too fast for a fresh entry.");
 if((trendUp&&s.label==="MOVING DOWN")||(trendDown&&s.label==="MOVING UP"))reasons.push("Recent price swings are pointing the other way.");
 if(!fresh)reasons.push("The latest Coinbase price is out of date.");
 if(microDirection==="UNKNOWN")reasons.push("There is not enough one-minute price history to time an entry.");
 else if((higher&&!microUp)||(lower&&!microDown))reasons.push("The last few minutes have not confirmed the 15-minute direction.");
 const candidatePlan=directionalSignal==="WAIT"?{status:"WAIT",reason:"No five-of-seven directional consensus right now."}:(()=>{const p=makePlan(direction,contract,budget,currentEnd,now);return p.status==="INDICATIVE_PLAN"?p:{status:"WAIT",reason:p.reason||"Verified executable contract prices and fees are not available."}})();
 const marketSignal=candidatePlan.status==="INDICATIVE_PLAN"&&contract?.available===true&&contract?.coinbaseExecutableVerified===true?directionalSignal:"WAIT";
 const plan=candidatePlan;
 const microRecent=(Array.isArray(microCandles)?microCandles:[]).slice(-4,-1);
 const triggerHigh=microRecent.length?Math.max(...microRecent.map(x=>x.high)):null;
 const triggerLow=microRecent.length?Math.min(...microRecent.map(x=>x.low)):null;
 const triggerPrice=consensusDirection==="UP"&&Number.isFinite(triggerHigh)?round(triggerHigh+.05*atrNow,2):consensusDirection==="DOWN"&&Number.isFinite(triggerLow)?round(triggerLow-.05*atrNow,2):null;
 const latestExitMs=currentEnd-60000;
 const maxHoldSeconds=Math.max(0,Math.floor((latestExitMs-now)/1000));
 const actionPlan=consensusDirection==="NEUTRAL"||!fresh?{action:"WAIT",headline:"WAIT — NO CONFIRMED SETUP",whatToDo:"Do not enter. Wait for specialist agreement and a fresh market quote.",entryTrigger:null,btcTarget:null,btcInvalidation:null,exitBefore:new Date(latestExitMs).toISOString(),maxHoldSeconds,exitRule:"No position should be opened from this reading."}:{action:"WAIT",headline:"WAIT — ENTRY NOT CLEARED",whatToDo:"Bitcoin has a "+consensusDirection+" directional lean, but WOLF has not verified an executable Coinbase contract quote and fee. Do not buy yet.",entryTrigger:triggerPrice?{condition:consensusDirection==="UP"?"A completed 1-minute candle closes above this BTC level":"A completed 1-minute candle closes below this BTC level",btcPrice:triggerPrice}:null,btcTarget:predictionSetup?.targetBtcPrice??null,btcInvalidation:predictionSetup?.invalidationBtcPrice??null,exitBefore:new Date(latestExitMs).toISOString(),maxHoldSeconds,exitRule:"If an entry is later cleared, exit at the BTC invalidation level, take profit at the BTC target level, or close no later than 60 seconds before this 15-minute contract window ends. BTC levels are not contract sell prices."};
 if(directionalSignal!=="WAIT"&&plan.status!=="INDICATIVE_PLAN")reasons.push("The chart points "+direction.toLowerCase()+", but live contract prices or fee details are not ready for a safe estimate.");
 const currentWindowEnd=new Date(currentEnd).toISOString(),exitPlan=plan.status==="INDICATIVE_PLAN"?{status:"INDICATIVE",targetRoiPercent:plan.targetRoiPercent,stopLossRoiPercent:plan.stopLossRoiPercent,targetExitBid:plan.estimatedTargetExitBid,stopExitBid:plan.estimatedStopExitBid,latestExitTime:plan.latestExitTime}: {status:"UNAVAILABLE",reason:plan.reason};
 const agents=[
  {name:"TREND",stance:trend,detail:trend==="UP"?"Bitcoin's recent average price is above its slower average.":trend==="DOWN"?"Bitcoin's recent average price is below its slower average.":"The short-term averages are almost level."},
  {name:"FIBONACCI",stance:fib?"PRICE LEVELS READY":"UNAVAILABLE",detail:fib?"WOLF mapped recent pullback levels to see where price may pause.":"Not enough price history to map levels."},
  {name:"MOMENTUM",stance:m.trend+" · RSI "+round(r,1),detail:m.trend==="UP"?"Recent buying pressure is stronger.":"Recent buying pressure is weak or fading."},
  {name:"MARKET STRUCTURE",stance:s.label,detail:s.label==="MOVING UP"?"Recent highs and lows are both rising.":s.label==="MOVING DOWN"?"Recent highs and lows are both falling.":"Recent highs and lows do not show a clear direction."},
  {name:"SCALP TIMING",stance:microDirection,detail:microDirection==="UP"||microDirection==="DOWN"?"One-minute averages show short-term direction; this alone does not authorize an entry.":"Short-term timing is unclear."},
  {name:"VOLUME SPECIALIST",stance:volumeVote==="NEUTRAL"?"LOW / MIXED PARTICIPATION":volumeVote+" VOLUME CONFIRMATION",detail:"Completed 15-minute volume is "+round(volRatio,2)+" times its recent average; candle direction "+candleDirection+"."},
  {name:"ORDER FLOW SPECIALIST",stance:flowUsable?flowDirection+" AGGRESSION":"NO RELIABLE TAPE",detail:flowUsable?"Last 60 seconds: taker-initiated buyers "+round(marketFlow.buyPercent,1)+"%, sellers "+round(marketFlow.sellPercent,1)+"%.":"The last-60-second sample is unavailable or too small."},
  {name:"RISK CHECK",stance:contract?.coinbaseExecutableVerified===true?"EXECUTION DATA VERIFIED":"BLOCKED",detail:contract?.coinbaseExecutableVerified===true?"Checking live executable contract prices and fees.":"Coinbase executable contract prices and fees are not verified, so WOLF blocks real-money entry instructions."},
  {name:"CHIEF STRATEGIST",stance:consensusLabel+" · "+consensusCount+"/7",detail:consensusDirection==="NEUTRAL"?"The specialists are split; fewer than five of seven agree.":"At least five of seven specialists agree on "+consensusDirection.toLowerCase()+". This is a forecast, not a guarantee."}
 ];
 let commentary;
 if(!fresh)commentary="I can't give you a fresh call yet. The live Bitcoin price is out of date, so I'm waiting for a clean update.";
 else if(marketSignal==="WAIT"&&directionalSignal!=="WAIT")commentary="The specialists lean "+consensusDirection+". BTC is around $"+round(spot,2)+". Watch for a completed one-minute candle to confirm. Do not buy yet: I cannot verify the exact Coinbase prediction-contract ask, available size, or fee. BTC target and invalidation levels are not contract prices.";
 else if(marketSignal==="WAIT")commentary="I'm waiting. The bigger 15-minute move and the last few minutes aren't lining up clearly enough yet. I don't want to rush you into a trade. "+(reasons[0]||"I'll check again shortly");
 else if(plan.status==="INDICATIVE_PLAN")commentary="Bitcoin is leaning "+(direction==="UP"?"up":"down")+", and the recent momentum agrees. I found a matching 15-minute contract and worked out an estimated plan using its current public prices. Check the price and fee shown by Coinbase before you enter. I'll keep watching for the exit target, the loss limit, or another fresh setup.";
 else commentary="Bitcoin is leaning "+(direction==="UP"?"up":"down")+", but I can't confirm a safe contract price and fee yet. Don't enter based on the Bitcoin chart alone. I'll keep checking and tell you when the contract information is ready.";
 const executionReason=contract?.reason||"The live contract price is not available.";
 return {symbol:"BTC-USD",action:"WAIT",marketSignal,actionPlan,consensus:{direction:consensusDirection,label:consensusLabel,votes:consensusCount,total:7,agents:consensusAgents,weightedVotes:{up:round(upWeight,2),down:round(downWeight,2)}},predictionSetup,tradeStatus:plan.status,marketBias:direction,trendState,directionalOutlook,spotPrice:Number(quote.price),quoteAsOf:quote.marketTime||quote.receivedAt,quoteReceivedAt:quote.receivedAt,quoteAgeMs:quoteAge,feedFresh:fresh,source:"COINBASE EXCHANGE PUBLIC REST",generatedAt:new Date(now).toISOString(),window:{start:new Date(currentStart).toISOString(),end:currentWindowEnd,startMs:currentStart,endMs:currentEnd,secondsRemaining:Math.max(0,Math.ceil((currentEnd-now)/1000))},decision:"WAIT",directionBias:direction,marketAlignment:higher?"BULLISH":lower?"BEARISH":"MIXED",indicators:{rsi:round(r,1),ema9:round(fast.at(-1)),ema21:round(slow.at(-1)),macd:m,atr15m:round(atr(candles)),volumeRatio:round(volRatio,2),structure:s,fibonacci:fib,support:round(Math.min(...candles.slice(-32).map(c=>c.low))),resistance:round(Math.max(...candles.slice(-32).map(c=>c.high)))},agents,oneMinuteCheck:{direction:microDirection,latestClosedCandle:microCandles?.at(-1)?.time??null},contractExecution:{available:false,source:contract?.source||"KALSHI PUBLIC MARKET DATA",referenceQuotesAvailable:contract?.referenceQuotesAvailable===true,coinbaseExecutableVerified:false,reason:executionReason,market:contract?.market||null,quotes:contract?.quotes||null,settlement:contract?.settlement||null,fees:contract?.fees||null},entryPlan:plan,exitPlan,commentary,instructions:commentary,analysisReasons:reasons,candles:candles.slice(-100),latestClosedCandle:last.time,disclaimer:"Rule-based analysis, not guaranteed predictions. Contract prices and fees are indicative until confirmed in Coinbase. Manual execution only; WOLF never places orders."};
}
