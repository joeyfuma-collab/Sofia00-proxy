const BASE="https://external-api.kalshi.com/trade-api/v2";
const SERIES="KXBTC15M";
const cache=new Map();
async function getJson(path,ttl=0){
 const hit=cache.get(path),now=Date.now();if(hit&&now-hit.at<ttl)return hit.value;
 const response=await fetch(BASE+path,{headers:{accept:"application/json"},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error("Kalshi market-data request failed ("+response.status+").");
 const value=await response.json();cache.set(path,{at:now,value});return value;
}
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null};
const time=v=>{const n=Date.parse(v);return Number.isFinite(n)?n:null};
const roundUpCent=n=>Math.ceil((n-1e-12)*10000)/10000;
const best=levels=>{
 if(!Array.isArray(levels)||!levels.length)return null;
 const valid=levels.map(x=>({price:num(x?.[0]),size:num(x?.[1])})).filter(x=>x.price!==null&&x.size!==null&&x.size>0);
 return valid.length?valid.reduce((a,b)=>b.price>a.price?b:a):null;
};
export function deriveBinaryQuotes(book){
 const yes=best(book?.yes_dollars||book?.yes||[]),no=best(book?.no_dollars||book?.no||[]);
 return {yesBid:yes?.price??null,yesBidSize:yes?.size??0,noBid:no?.price??null,noBidSize:no?.size??0,yesAsk:no?+(1-no.price).toFixed(4):null,yesAskSize:no?.size??0,noAsk:yes?+(1-yes.price).toFixed(4):null,noAskSize:yes?.size??0};
}

export function feeFor(price,contracts,multiplier=1,kind="taker"){
 if(!Number.isFinite(price)||!Number.isFinite(contracts)||contracts<=0)return null;
 return roundUpCent(Math.max(0,multiplier)*(kind==="maker"?.0175:.07)*contracts*price*(1-price));
}
function mappingCheck(market,series){
 const title=[market?.title,market?.subtitle,market?.yes_sub_title].filter(Boolean).join(" ").toLowerCase();
 const rules=[market?.rules_primary,market?.rules_secondary].filter(Boolean).join(" ").toLowerCase();
 const yesLabel=String(market?.yes_sub_title||"").toLowerCase();
 const yesIsUp=/\b(up|higher|above)\b/.test(yesLabel||title);
 const bitcoinReference=/\b(bitcoin|btc)\b/.test(title+" "+rules);
 const sources=(series?.settlement_sources||[]).map(x=>String(x.name||"")+" "+String(x.url||"")).join(" ").toLowerCase();
 const brti=/cf benchmarks|brti|bitcoin real.time index/.test(sources+" "+rules);
 return {yesIsUp,bitcoinReference,brti,sourceNames:(series?.settlement_sources||[]).map(x=>x.name)};
}
export function matchesCurrent15mWindow(market,now=Date.now()){
 const open=time(market?.open_time),close=time(market?.close_time);if(open===null||close===null)return false;
 const start=Math.floor(now/900000)*900000,end=start+900000;
 return Math.abs(open-start)<=30000&&Math.abs(close-end)<=30000&&open<=now+5000&&close>now;
}
export async function getBtc15mContract(now=Date.now()){
 const receivedAt=new Date().toISOString();
 try{
  const [list,seriesData]=await Promise.all([getJson("/markets?series_ticker="+SERIES+"&status=open&limit=100",1500),getJson("/series/"+SERIES,60000)]);
  const series=seriesData.series||{},market=(list.markets||[]).find(m=>matchesCurrent15mWindow(m,now));
  if(!market)return {available:false,referenceQuotesAvailable:false,source:"KALSHI PUBLIC MARKET DATA",receivedAt,reason:"No active BTC 15-minute contract matched the current window.",seriesTicker:SERIES};
  const detailData=await getJson("/markets/"+encodeURIComponent(market.ticker),1000),full=detailData.market||market,mapping=mappingCheck(full,series);
  const status=String(full.status||market.status||"").toLowerCase(),current=["open","active"].includes(status);
  const yesBid=num(full.yes_bid_dollars),noBid=num(full.no_bid_dollars);
  const yesAsk=num(full.yes_ask_dollars)??(noBid===null?null:+(1-noBid).toFixed(4));
  const noAsk=num(full.no_ask_dollars)??(yesBid===null?null:+(1-yesBid).toFixed(4));
  const quotes={yesBid,yesAsk,noBid,noAsk,yesBidSize:num(full.yes_bid_size_fp),yesAskSize:num(full.yes_ask_size_fp),noBidSize:num(full.no_bid_size_fp),noAskSize:num(full.no_ask_size_fp),lastPrice:num(full.last_price_dollars),volume24h:num(full.volume_24h_fp),openInterest:num(full.open_interest_fp)};
  const quoteSides=[yesAsk,noAsk,yesBid,noBid].every(v=>v!==null&&v>0&&v<1);
  const referenceQuotesAvailable=current&&quoteSides&&mapping.yesIsUp&&mapping.bitcoinReference&&mapping.brti;
  const feeType=String(series.fee_type||"").toLowerCase(),multiplier=num(series.fee_multiplier)??1,feeFormulaVerified=feeType.startsWith("quadratic");
  let reason="Market quote, outcome mapping, or settlement source could not be verified.";
  if(!current)reason="The current BTC contract is not open.";
  else if(!quoteSides)reason="The market feed did not provide usable two-sided contract prices.";
  else if(!mapping.yesIsUp||!mapping.bitcoinReference)reason="WOLF could not confirm that YES means BTC UP for this contract.";
  else if(!mapping.brti)reason="WOLF could not confirm the CF Benchmarks BRTI settlement source from the contract rules.";
  else reason="Live Kalshi market prices and BRTI settlement wording are available. These are reference prices; check Coinbase's order preview before entering.";
  return {available:false,referenceQuotesAvailable,coinbaseExecutableVerified:false,source:"KALSHI PUBLIC MARKET SNAPSHOT",receivedAt,seriesTicker:SERIES,
   market:{ticker:full.ticker,eventTicker:full.event_ticker,title:full.title||full.subtitle||"BTC 15-minute UP/DOWN",status:full.status,openTime:full.open_time,closeTime:full.close_time,secondsRemaining:Math.max(0,Math.ceil((time(full.close_time)-now)/1000)),strike:full.floor_strike??null,strikeType:full.strike_type??null,yesLabel:full.yes_sub_title??null,rules:full.rules_primary??null},
   quotes:{...quotes,yesSpread:yesAsk!==null&&yesBid!==null?+(yesAsk-yesBid).toFixed(4):null,noSpread:noAsk!==null&&noBid!==null?+(noAsk-noBid).toFixed(4):null},
   settlement:{sources:mapping.sourceNames,brtiVerified:mapping.brti,yesIsUp:mapping.yesIsUp},
   fees:{feeType,feeMultiplier:multiplier,calculationVerified:feeFormulaVerified,formula:feeFormulaVerified?"round up(multiplier × 0.07 × contracts × price × (1-price))":"unknown"},reason};
 }catch(error){return {available:false,referenceQuotesAvailable:false,source:"KALSHI PUBLIC MARKET DATA",receivedAt,seriesTicker:SERIES,reason:error.name==="TimeoutError"?"Kalshi market-data request timed out.":"Kalshi feed unavailable: "+error.message};}
}