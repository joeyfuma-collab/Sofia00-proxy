# WOLF — Intelligence Workbench

Mobile-friendly foundation for a modular research platform covering crypto, equities and future sports forecasting.

## v0.1.0 implemented
- Dark command-center dashboard.
- Technical analysis prototype: EMA 9/21, RSI 14, one-candle momentum and transparent heuristic score.
- Independent paper risk gate with configurable risk budget, stop distance and max concurrent positions.
- Simulated LONG/SHORT portfolio, open/close actions and persistent JSON ledger.
- Decision activity log, API, Dockerfile and basic tests.

## Important limitations
**SIMULATION ONLY.** There is no live brokerage, Coinbase, exchange, wallet or sportsbook integration. Market cards and candle series are deterministic demo data, not live prices. Confidence is a heuristic display, not a calibrated probability. This prototype is not a validated strategy and must not be used to place real trades. Sports forecasting, equity fundamentals, multi-agent orchestration, Telegram alerts and live market feeds are not implemented yet.

## Run
Requires Node.js 20+.
```bash
npm install
npm start
```
Open http://localhost:3000. Local state persists in `.data/wolf.json`. Run `npm test`.

## API
- GET /api/health
- GET /api/dashboard
- GET /api/market
- POST /api/analyze with {"symbol":"BTC-USD"}
- POST /api/paper/open with {"symbol":"BTC-USD","side":"LONG","quantity":0.001}
- POST /api/paper/close/:id
- PUT /api/settings
- POST /api/reset

## Roadmap
1. Timestamped market-data adapters and stale-data handling.
2. Separate Crypto, Equity and Sports research agents.
3. Independent risk supervisor able to veto every proposal.
4. Out-of-sample backtests including fees, slippage, drawdown and benchmarks.
5. Telegram notifications after signal quality and user controls are validated.
6. Any future live execution requires separate explicit opt-in, least-privilege credentials stored only as deployment secrets, strict order limits and an emergency kill switch. Never share secrets in chat or commit them to source control.

## Bitcoin 15-minute research lab (v0.2 workstream)
- New `POST /api/crypto/bitcoin-lab` endpoint produces 15m, 1h and 4h trend/RSI views, alignment gating and an EMA crossover backtest report.
- Backtest applies configurable fixed round-trip fee/slippage assumptions and reports return, max drawdown, trade count, win rate and profit factor.
- Dashboard includes a button to run the lab and display the report.
- Current implementation still uses deterministic synthetic candles. The results are a software demonstration only, not evidence of edge or expected returns. Do not use its outputs for live trading.
- The strategy is deliberately a baseline, not an autonomous execution agent. Next required work is a real timestamped market-data adapter, data-quality checks, walk-forward/out-of-sample evaluation, funding and liquidation modelling, and paper-forward testing.


## Live market data update
WOLF v0.2 uses Coinbase Exchange public REST endpoints for real BTC-USD, ETH-USD, SOL-USD and XRP-USD spot quotes and completed 15-minute OHLCV candles. Market cards refresh every 10 seconds; the analysis lab downloads up to 600 real 15-minute candles and checks 15m/1h/4h alignment. Public endpoints require no API key. If Coinbase is unavailable, WOLF returns a data error rather than fabricating fallback prices. Prices are Coinbase venue prices, not a consolidated market-wide quote, and may differ from other exchanges. This is still paper execution only; no broker credentials or real order placement are connected.

Data provider documentation: https://docs.cloud.coinbase.com/exchange/reference/exchangerestapi_getproductticker and https://docs.cloud.coinbase.com/exchange/reference/exchangerestapi_getproductcandles
