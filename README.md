# Global Landed Cost, Tariff & Tax Rules (2026 / 2027)

Zero-dependency, deterministic JavaScript calculation engines and verified statutory JSON schedules covering **2026 and 2027** cross-border import duties, customs fees, self-employment taxes, and e-commerce marketplace fees across the **US, EU, UK, Australia, and Japan**.

Interactive free web calculators (6 languages, zero signup): **[globalcostcalc.com](https://globalcostcalc.com/)** · **[Free Embed Widgets](https://globalcostcalc.com/embed/)** · **[Live JSON Feed](https://globalcostcalc.com/data/2027-rates.json)** · **[Statutory Changelog](https://globalcostcalc.com/updates/)**

## What's Inside
- `data/2027-rates.json` — Machine-readable statutory constants (also served live with `Access-Control-Allow-Origin: *` at `https://globalcostcalc.com/data/2027-rates.json`)
- `src/landed-cost-engine.js` — US FY2027 CBP MPF/HMF, EU `€3` flat duty + Nov 2026 `€2/line` handling fee, UK `£135`/20% VAT, Australia `A,000`/ABF IPC/DAFF/10% GST, Japan 60% personal rule vs. 100% commercial CIF
- `src/freelance-tax-engine.js` — 2026 & 2027 toggleable engine (US IRS Rev. Proc. 2026-35 & `,300` SSA cap, UK 62% taper band, Spain RDL 46/2026 MEI 1.0%, France URSSAF, Germany `€12,564` Grundfreibetrag, Japan Blue Return `¥650,000`)
- `src/marketplace-fee-engine.js` — 4-channel net profit comparator (Amazon FBA incl. Jan 15, 2027 `+.19/unit` benchmark, Shopify DTC, Etsy + Offsite Ads, TikTok Shop)
- `examples/worked-benchmarks.md` — Cross-checked statutory examples

## Quick Comparison Table (2026–2027 Customs Regimes)

| Destination | Valuation Basis | Low-Value Rule | Gov. Entry / Handling Fee | Import Tax |
| :--- | :--- | :--- | :--- | :--- |
| **United States (FY2027)** | FOB | `` de minimis suspended (permanent repeal Jul 1, 2027) | `.77` informal / `0.3464%` formal (`.58–.86`) + `0.125%` ocean HMF | None federal |
| **EU (DE 19%, FR 20%, ES 21%)** | CIF | `€3/heading` flat duty `≤ €150` | `€2/line` EU Union Handling Fee (active Nov 1, 2026) | 19%–21% VAT |
| **United Kingdom** | CIF | `£0` duty `≤ £135` (repeal by Oct 2028) | Carrier disbursement | 20% VAT (PVA eligible) |
| **Australia (ABF / ATO)** | FOB / VoTI | `A` duty & IPC `≤ A,000` | `A` / `A` IPC + `A` air / `A` sea DAFF | 10% GST |
| **Japan** | 60% retail (personal) / CIF (commercial) | Personal exempt `≤ ¥10,000` taxable (`¥16,666` retail) | Broker / carrier fee | 10% JCT |

## Usage (Node.js / Browser)

```js
const { calculateLandedCost } = require('./src/landed-cost-engine');

const result = calculateLandedCost({
  origin: 'CN',
  destination: 'AU',
  shipmentType: 'commercial',
  shippingMode: 'ocean',
  unitCost: 45,
  quantity: 150,
  shipping: 640,
  insurance: 45,
  baseDutyRate: 0, // ChAFTA Certificate of Origin
  extraTariffRate: 0,
  brokerFee: 95
});
console.log(result.landedCostPerUnit); // 55.96 (AUD)
```

## Bulk Automation & AI-Agent (MCP) Actors
- **[Shopify & Amazon FBA Landed Cost & Margin Calculator (Apify Actor)](https://apify.com/retrobriggs/ecommerce-landed-cost-tariff-margin-calculator)** — Run 100–5,000 SKUs via API, CSV, Google Sheets, n8n, or MCP.
- **[Shopify & WooCommerce Agentic Commerce Feed Compiler — UCP/ACP (Apify Actor)](https://apify.com/retrobriggs/agentic-commerce-ucp-acp-feed-compiler)** — Audit AI shopping readiness and compile ACP feeds, UCP manifests, `llms.txt`, and Product JSON-LD patches.

## License
MIT © GlobalCostCalc. Planning estimates only — verify binding classifications and filings with a licensed customs broker or CPA.

## Free Public Zero-Auth REST API, Google Sheets & ChatGPT Actions

Call these exact deterministic 2026-2027 engines straight from HTTP, Google Sheets, Zapier/Make/n8n, or ChatGPT Custom GPT Actions (zero API key, open CORS `*`):

- **Interactive Playground & Docs:** https://globalcostcalc.com/api-docs/
- **OpenAPI 3.1 Spec (ChatGPT Actions):** https://globalcostcalc.com/openapi.json
- **Live JSON / CSV / Scalar Endpoint:** `https://globalcostcalc.com/api/v1/calculate`

### Copy-Paste Google Sheets Formulas (`=IMPORTDATA`)

```excel
=IMPORTDATA("https://globalcostcalc.com/api/v1/calculate?tool=duty&dest=US&origin=CN&unitCost=45&qty=10&shipping=120&baseDuty=5&extraTariff=25&format=value&field=totalLandedCost")
=IMPORTDATA("https://globalcostcalc.com/api/v1/calculate?tool=freelance&country=US&taxYear=2027&gross=150000&expenses=15000&usState=CA&format=value&field=netTakeHomeAnnual")
=IMPORTDATA("https://globalcostcalc.com/api/v1/calculate?tool=scorp&taxYear=2027&profit=150000&w2Salary=65000&state=TX&format=value&field=netSavings")
=IMPORTDATA("https://globalcostcalc.com/api/v1/calculate?tool=marketplace&preset=US_MKT&price=49&landedCost=13&format=value&field=byId.amazon.netProfit")
```

### Quick `curl` Example

```bash
curl -s "https://globalcostcalc.com/api/v1/calculate?tool=duty&dest=US&origin=CN&unitCost=45&qty=10&shipping=120&baseDuty=5&extraTariff=25"
```

Pass `format=csv` for a flat 2-row CSV table or `format=value&field=<key>` for a single spreadsheet cell.
