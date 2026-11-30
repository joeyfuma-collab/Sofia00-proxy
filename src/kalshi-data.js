const BASE="https://external-api.kalshi.com/trade-api/v2";
const SERIES="KXBTC15M";
const cache=new Map();
async function getJson(path,ttl=0){
  const key=path,now=Date.now(),hit=cache.get(key);
  if(hit&&now-hit.at<ttl)return hit.value;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{
    const response=await fetch(BASE+path,{headers:{accept:"application/json"},signal:controller.signal});
    if(!response.ok)throw new Error("Kalshi market-data request failed ("+response.status+").");
    const value=await response.json();cache.set(key,{at:now,value});return value;
  }finally{clearTimeout(timer)}
}
const num=v=>{const n=Number(v);return Number.isFinite(n)?n:null};
const time=v=>{const n=Date.parse(v);return Number.isFinite(n)?n:null};
const best=levels=>{
  if(!Array.isArray(levels)||!levels.length)return null;
  const valid=levels.map(x=>({price:num(x?.[0]),size:num(x?.[1])})).filter(x=>x.price!==null&&x.size!==null&&x.size>0);
  if(!valid.length)return null;
  return valid.reduce((a,b)=>b.price>a.price?b:a);
};
export function deriveBinaryQuotes(book){
  const yes=best(book?.yes_dollars||book?.yes||[]);
  const no=best(book?.no_dollars||book?.no||[]);
  return {
    yesBid:yes?.price??null,yesBidSize:yes?.size??0,
    noBid:no?.price??null,noBidSize:no?.size??0,
    yesAsk:no?+(1-no.price).toFixed(4):null,yesAskSize:no?.size??0,
    noAsk:yes?+(1-yes.price).toFixed(4):null,noAskSize:yes?.size??0
  };
}
export function matchesCurrent15mWindow(market,now=Date.now()){
  const open=time(market?.open_time),close=time(market?.close_time);
  if(open===null||close===null)return false;
  const start=Math.floor(now/900000)*900000,end=start+900000;
  return Math.abs(open-start)<=30000&&Math.abs(close-end)<=30000&&open<=now+5000&&close>now;
}
function mappingCheck(market,series){
  const title=[market?.title,market?.subtitle,market?.yes_sub_title].filter(Boolean).join(" ").toLowerCase();
  const rules=[market?.rules_primary,market?.rules_secondary].filter(Boolean).join(" ").toLowerCase();
  const yesIsUp=/\b(up|higher|above)\b/.test(title);
  const bitcoinReference=/\b(bitcoin|btc)\b/.test(title+" "+rules);
  const sources=(series?.settlement_sources||[]).map(x=>x.name+" "+x.url).join(" ").toLowerCase();
  const brti=/cf benchmarks|brti|bitcoin real.time index/.test(sources+" "+rules);
  return {yesIsUp,bitcoinReference,brti,sourceNames:(series?.settlement_sources||[]).map(x=>x.name)};
}
export async function getBtc15mContract(now=Date.now()){
  const receivedAt=new Date().toISOString();
  try{
    const [list,seriesData]=await Promise.all([
      getJson("/markets?series_ticker="+SERIES+"&status=open&limit=100",2500),
      getJson("/series/"+SERIES,60000)
    ]);
    const series=seriesData.series||{},markets=list.markets||[];
    const market=markets.find(m=>matchesCurrent15mWindow(m,now));
    if(!market)return {available:false,source:"KALSHI PUBLIC REST",receivedAt,reason:"No currently open KXBTC15M market matches the current UTC 15-minute window.",seriesTicker:SERIES};
    const [detailData,bookData]=await Promise.all([
      getJson("/markets/"+encodeURIComponent(market.ticker),1000),
      getJson("/markets/"+encodeURIComponent(market.ticker)+"/orderbook?depth=10",1000)
    ]);
    const full=detailData.market||market,book=bookData.orderbook_fp||bookData.orderbook||{};
    const quotes=deriveBinaryQuotes(book),mapping=mappingCheck(full,series);
    const status=String(full.status||market.status||"").toLowerCase();
    const current=status==="open"||status==="active";
    const quoteSides=[quotes.yesAsk,quotes.noAsk,quotes.yesBid,quotes.noBid].every(v=>v!==null&&v>0&&v<1);
    const spreadYes=quotes.yesAsk!==null&&quotes.yesBid!==null?+(quotes.yesAsk-quotes.yesBid).toFixed(4):null;
    const spreadNo=quotes.noAsk!==null&&quotes.noBid!==null?+(quotes.noAsk-quotes.noBid).toFixed(4):null;
    const referenceQuotesAvailable=current&&quoteSides&&mapping.yesIsUp&&mapping.bitcoinReference&&mapping.brti;
    const available=false;
    let reason="Live quotes found, but contract status, side mapping, or CF Benchmarks settlement source could not be fully verified.";
    if(!current)reason="The matching contract is not currently open.";
    else if(!quoteSides)reason="The live order book is missing a usable bid or ask on one or both sides.";
    else if(!mapping.yesIsUp||!mapping.bitcoinReference)reason="WOLF could not verify that YES means BTC UP from the market wording and rules.";
    else if(!mapping.brti)reason="The series settlement source did not explicitly identify CF Benchmarks BRTI; settlement mapping is not verified.";
    else reason="Live Kalshi reference quotes and CF Benchmarks settlement source are verified, but WOLF has not verified that this exact market and price are executable inside Coinbase. WAIT; no Coinbase trade call is allowed.";
    return {
      available,referenceQuotesAvailable,coinbaseExecutableVerified:false,source:"KALSHI PUBLIC REST ORDER BOOK",receivedAt,seriesTicker:SERIES,
      market:{ticker:full.ticker,eventTicker:full.event_ticker,title:full.title||full.subtitle||"BTC 15-minute UP/DOWN",status:full.status,openTime:full.open_time,closeTime:full.close_time,secondsRemaining:Math.max(0,Math.ceil((time(full.close_time)-now)/1000)),strike:full.floor_strike??null,strikeType:full.strike_type??null,yesLabel:full.yes_sub_title??null,rules:full.rules_primary??null},
      quotes:{...quotes,yesSpread:spreadYes,noSpread:spreadNo},
      settlement:{sources:mapping.sourceNames,brtiVerified:mapping.brti,yesIsUp:mapping.yesIsUp},
      fees:{feeType:series.fee_type??null,feeMultiplier:series.fee_multiplier??null,calculationVerified:false},
      reason
    };
  }catch(error){
    return {available:false,source:"KALSHI PUBLIC REST",receivedAt,seriesTicker:SERIES,reason:error.name==="AbortError"?"Kalshi data request timed out.":"Kalshi feed unavailable: "+error.message};
  }
}
