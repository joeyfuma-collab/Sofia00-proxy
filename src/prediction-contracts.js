const finite=(v)=>Number.isFinite(Number(v));
export function evaluateBtcPredictionContract(input,oracle){
  const strike=Number(input.strikePrice),upAsk=Number(input.upAskCents),downAsk=Number(input.downAskCents),fee=Number(input.feeCents||0),expiry=new Date(input.expiryTime).getTime(),now=Date.now();
  if(!finite(strike)||strike<=0)throw Error("Enter the contract's BTC reference/strike price from its details.");
  if(!finite(upAsk)||!finite(downAsk)||upAsk<=0||upAsk>=100||downAsk<=0||downAsk>=100)throw Error("Enter current UP and DOWN ask prices in cents (1–99).");
  if(!finite(fee)||fee<0||fee>=100)throw Error("Enter a valid estimated fee in cents per contract.");
  if(!Number.isFinite(expiry)||expiry<=now)throw Error("Enter a future expiration time for the selected 15-minute contract.");
  const secondsRemaining=Math.floor((expiry-now)/1000),spot=Number(oracle.quotePrice),distancePct=((spot-strike)/strike)*100;
  const direction=oracle.marketAlignment==="BULLISH"&&oracle.rsi15>=48?"UP":oracle.marketAlignment==="BEARISH"&&oracle.rsi15<=52?"DOWN":"NEUTRAL";
  const selectedAsk=direction==="UP"?upAsk:direction==="DOWN"?downAsk:null;
  const breakEvenCents=selectedAsk===null?null:+(selectedAsk+fee).toFixed(2);
  const netWinCents=selectedAsk===null?null:+(100-selectedAsk-fee).toFixed(2);
  const minutesRemaining=+(secondsRemaining/60).toFixed(1);
  return {
    product:"Coinbase BTC Up/Down · 15-minute prediction contract",
    directionBias:direction,
    decision:"NO TRADE — EDGE NOT YET PROVEN",
    spotPrice:spot,
    contractStrike: strike,
    distanceFromStrikePct:+distancePct.toFixed(4),
    upAskCents:upAsk,downAskCents:downAsk,feeCents:fee,
    selectedAskCents:selectedAsk,breakEvenWinRatePct:breakEvenCents,
    maxLossCents:selectedAsk===null?null:+(selectedAsk+fee).toFixed(2),
    netProfitIfCorrectCents:netWinCents,
    minutesRemaining,
    expiryTime:new Date(expiry).toISOString(),
    requiredEvidence:"WOLF currently has Coinbase spot candles, not the official CF Benchmarks BRTI settlement stream or a validated historical probability model. Directional alignment alone is not enough to justify buying a binary contract.",
    settlement:"Compare the contract's opening 60-second CF Benchmarks BRTI average with its final 60-second average, according to the specific market rules. Verify the rules shown on the contract.",
    dataQuality:{spotSource:"Coinbase Exchange public REST",settlementSourceAvailable:false,contractQuotes:"Manually entered snapshot; not live-verified",probabilityCalibrated:false},
    disclaimer:"Analysis only. No order is placed. Do not treat the directional bias as a buy recommendation."
  };
}
