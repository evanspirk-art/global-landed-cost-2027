/**
 * LandedCostGlobal — Verified 2026 / FY2027 Deterministic Customs & Landed-Cost Engine
 * Pure ES6, zero external dependencies, runs 100% client-side.
 *
 * Verified Regulatory Constants (as of December 2026 / FY2027):
 * - US (FY2027, effective Oct 1, 2026): Section 321 $800 de minimis suspended/repealed for commercial entries.
 *   Formal Entry MPF (> $2,500 or formal required): 0.3464% of FOB, min $34.58, max $670.86.
 *   Informal Automated Entry MPF (<= $2,500): $2.77 flat.
 *   Harbor Maintenance Fee (HMF): 0.125% of cargo value for commercial ocean freight only (no min/max; air/truck/rail exempt).
 *   Duty base: FOB (product value only).
 * - EU (DE 19%, FR 20%, ES 21%): <= EUR 150 simplified flat EUR 3 customs duty per tariff heading;
 *   > EUR 150 ad valorem duty on CIF. Active Nov 1, 2026: EUR 2/line EU Union Handling Fee on
 *   commercial non-EU B2C shipments of any value (included in Import VAT base). Intra-EU shipments
 *   pay EUR 0 duty and EUR 0 handling fee. Import VAT on CIF + Duty (+ Handling Fee) from EUR 0.
 * - US FTA MPF Exemption (19 CFR § 24.23(c)): Qualifying MX/CA (USMCA) and KR (KORUS) entries
 *   at 0% base / 0% extra duty pay $0 MPF (commercial ocean HMF 0.125% still applies).
 * - Domestic exemption: US→US, GB→UK, JP→JP, AU→AU pay 0 duty, 0 MPF/HMF/IPC, 0 import tax.
 * - UK: <= GBP 135 duty waived (0%); > GBP 135 ad valorem duty on CIF. 20% Import VAT on CIF + Duty from GBP 0.
 * - Australia (AU, ABF/ATO 2026–2027): <= AUD 1,000 low-value goods pay 0% customs duty & AUD 0 ABF IPC, plus 10% ATO GST
 *   on CIF (collected at checkout by registered sellers). > AUD 1,000 pays ad valorem duty on FOB, ABF Electronic IPC
 *   (AUD 50 for $1k–$9,999; AUD 152 for >=$10k) + DAFF Biosecurity (AUD 48 air / AUD 71 sea), and 10% GST on VoTI (FOB + Duty + Freight + Insurance).
 * - Japan:
 *   Personal use: Taxable Value = 60% of retail goods price (excl. shipping/insurance). Exempt if <= JPY 10,000
 *   (i.e., retail price <= JPY 16,666). Otherwise Duty + 10% JCT on (Taxable Value + Duty).
 *   Commercial use: Taxable Value = 100% CIF (goods + shipping + insurance). Duty + 10% JCT on (CIF + Duty).
 */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.LandedCostEngine = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const REGIMES = {
    US: {
      code: 'US',
      currency: 'USD',
      symbol: '$',
      decimals: 2,
      vatRate: 0, // No federal VAT (state sales tax collected at retail, not customs)
      basis: 'FOB',
      mpfFormalRate: 0.003464,
      mpfFormalMin: 34.58,
      mpfFormalMax: 670.86,
      mpfInformalAuto: 2.77,
      hmfRate: 0.00125, // 0.125% Harbor Maintenance Fee on US commercial ocean entries (no min/max)
      formalThreshold: 2500,
      defaultBrokerFee: 18.00,
      defaultTariffRate: 5.0,
      defaultExtraTariffRate: 25.0 // e.g., Section 301 / additional tariff when applicable
    },
    DE: {
      code: 'DE',
      currency: 'EUR',
      symbol: '€',
      decimals: 2,
      vatRate: 19.0,
      basis: 'CIF',
      euLowValueThreshold: 150,
      euFlatDutyPerHeading: 3.00,
      euHandlingFeePerHeading: 2.00,
      defaultBrokerFee: 14.50,
      defaultTariffRate: 4.5,
      defaultExtraTariffRate: 0
    },
    FR: {
      code: 'FR',
      currency: 'EUR',
      symbol: '€',
      decimals: 2,
      vatRate: 20.0,
      basis: 'CIF',
      euLowValueThreshold: 150,
      euFlatDutyPerHeading: 3.00,
      euHandlingFeePerHeading: 2.00,
      defaultBrokerFee: 15.00,
      defaultTariffRate: 4.5,
      defaultExtraTariffRate: 0
    },
    ES: {
      code: 'ES',
      currency: 'EUR',
      symbol: '€',
      decimals: 2,
      vatRate: 21.0,
      basis: 'CIF',
      euLowValueThreshold: 150,
      euFlatDutyPerHeading: 3.00,
      euHandlingFeePerHeading: 2.00,
      defaultBrokerFee: 14.00,
      defaultTariffRate: 4.5,
      defaultExtraTariffRate: 0
    },
    UK: {
      code: 'UK',
      currency: 'GBP',
      symbol: '£',
      decimals: 2,
      vatRate: 20.0,
      basis: 'CIF',
      ukDutyThreshold: 135,
      defaultBrokerFee: 12.00,
      defaultTariffRate: 4.0,
      defaultExtraTariffRate: 0
    },
    JP: {
      code: 'JP',
      currency: 'JPY',
      symbol: '¥',
      decimals: 0,
      vatRate: 10.0,
      basis: 'CIF_OR_60PCT',
      jpExemptionThreshold: 10000,
      jpPersonalFactor: 0.60,
      defaultBrokerFee: 1500,
      defaultTariffRate: 5.0,
      defaultExtraTariffRate: 0
    },
    AU: {
      code: 'AU',
      currency: 'AUD',
      symbol: 'A$',
      decimals: 2,
      vatRate: 10.0,
      basis: 'FOB_VOTI',
      auLowValueThreshold: 1000,
      auIpcMid: 50.00,
      auIpcHigh: 152.00,
      auBioAir: 48.00,
      auBioOcean: 71.00,
      defaultBrokerFee: 65.00,
      defaultTariffRate: 5.0,
      defaultExtraTariffRate: 0
    }
  };

  function clampNum(val, min) {
    const n = Number(val);
    if (!Number.isFinite(n)) return min;
    return n < min ? min : n;
  }

  function roundCurrency(val, decimals) {
    const factor = Math.pow(10, decimals);
    return Math.round((val + Number.EPSILON) * factor) / factor;
  }

  /**
   * Main calculation function.
   * @param {Object} input
   * @param {string} input.destination - 'US' | 'DE' | 'FR' | 'ES' | 'UK' | 'JP' | 'AU'
   * @param {string} input.shipmentType - 'commercial' | 'personal'
   * @param {string} [input.shippingMode='air'] - 'air' | 'ocean' (ocean adds 0.125% US HMF for commercial entries)
   * @param {string} [input.incoterm='FOB'] - 'FOB' | 'EXW' | 'CIF' | 'DDP' (CIF excludes separate freight/ins; DDP treats all border costs as included in unitCost)
   * @param {boolean} [input.euB2bExempt=false] - Set true for EU B2B wholesale imports > €150 exempt from the Nov 1, 2026 €2/line B2C Union Handling Fee
   * @param {number} input.unitCost - Cost of 1 item in destination currency
   * @param {number} input.quantity - Number of units (>= 1)
   * @param {number} input.shipping - Total international freight
   * @param {number} input.insurance - Total cargo insurance
   * @param {number} input.baseDutyRate - Standard HTS/HS duty % (0–100)
   * @param {number} input.extraTariffRate - Additional tariff % (e.g., Sec 301/232, 0–200)
   * @param {number} input.tariffHeadings - Distinct HS categories in shipment (for EU €3/heading rule)
   * @param {number} input.brokerFee - Carrier disbursement / customs clearance fee
   * @param {number} input.sellingPrice - Optional selling price per unit for margin calc
   */
  function calculateLandedCost(input) {
    const regime = REGIMES[input.destination] || REGIMES.US;
    const origin = input.origin || '';
    const shipmentType = input.shipmentType === 'personal' ? 'personal' : 'commercial';
    const shippingMode = input.shippingMode === 'ocean' ? 'ocean' : 'air';
    const incoterm = (input.incoterm === 'CIF' || input.incoterm === 'DDP' || input.incoterm === 'EXW') ? input.incoterm : 'FOB';
    const euB2bExempt = Boolean(input.euB2bExempt);
    const quantity = Math.max(1, Math.floor(clampNum(input.quantity, 1)));
    const unitCost = clampNum(input.unitCost, 0);
    const rawShipping = clampNum(input.shipping, 0);
    const rawInsurance = clampNum(input.insurance, 0);
    const shipping = (incoterm === 'CIF' || incoterm === 'DDP') ? 0 : rawShipping;
    const insurance = (incoterm === 'CIF' || incoterm === 'DDP') ? 0 : rawInsurance;
    const baseDutyRate = clampNum(input.baseDutyRate, 0);
    const extraTariffRate = clampNum(input.extraTariffRate, 0);
    const tariffHeadings = Math.max(1, Math.floor(clampNum(input.tariffHeadings, 1)));
    const rawBrokerFee = clampNum(input.brokerFee, 0);
    const brokerFee = incoterm === 'DDP' ? 0 : rawBrokerFee;
    const sellingPrice = clampNum(input.sellingPrice, 0);

    const goodsTotal = unitCost * quantity;
    const freightAndIns = shipping + insurance;
    const cifValue = goodsTotal + freightAndIns;

    let customsBase = cifValue;
    let dutyTotal = 0;
    let mpfFee = 0;
    let hmfFee = 0;
    let govProcessingFee = 0;
    let importTaxTotal = 0;
    let ruleNoteKey = 'standard';
    let entryType = 'standard';

    const isDomestic = (origin === 'US' && regime.code === 'US') || (origin === 'GB' && regime.code === 'UK') || (origin === 'JP' && regime.code === 'JP') || (origin === 'AU' && regime.code === 'AU');

    if (incoterm === 'DDP') {
      customsBase = 0;
      dutyTotal = 0;
      mpfFee = 0;
      hmfFee = 0;
      govProcessingFee = 0;
      importTaxTotal = 0;
      entryType = 'ddp_included';
      ruleNoteKey = 'ddp_supplier_included';
    } else if (isDomestic) {
      customsBase = 0;
      dutyTotal = 0;
      mpfFee = 0;
      hmfFee = 0;
      govProcessingFee = 0;
      importTaxTotal = 0;
      entryType = 'domestic';
      ruleNoteKey = 'domestic_no_customs';
    } else if (regime.code === 'US') {
      // US calculates ad valorem duties on FOB (goods value excluding international freight/insurance)
      customsBase = goodsTotal;
      const combinedDutyPct = (baseDutyRate + extraTariffRate) / 100;
      dutyTotal = customsBase * combinedDutyPct;

      // Qualifying FTA MPF exemption (19 CFR § 24.23(c)): USMCA (MX/CA) & KORUS (KR) with 0% duty
      const isFtaMpfExempt = (origin === 'MX' || origin === 'CA' || origin === 'KR') && baseDutyRate === 0 && extraTariffRate === 0;

      // FY2027 CBP Merchandise Processing Fee (effective Oct 1, 2026)
      // Commercial goods > $2,500 OR subject to additional Section 301/232 tariffs typically require Formal Entry
      const requiresFormal = goodsTotal > regime.formalThreshold || extraTariffRate > 0;
      if (goodsTotal === 0) {
        mpfFee = 0;
        entryType = 'zero';
      } else if (isFtaMpfExempt) {
        mpfFee = 0;
        entryType = 'us_fta_exempt';
        ruleNoteKey = 'us_fta_mpf_exempt';
      } else if (requiresFormal) {
        const rawMpf = goodsTotal * regime.mpfFormalRate;
        mpfFee = Math.min(regime.mpfFormalMax, Math.max(regime.mpfFormalMin, rawMpf));
        entryType = 'us_formal';
        ruleNoteKey = 'us_formal_2026';
      } else {
        mpfFee = regime.mpfInformalAuto;
        entryType = 'us_informal';
        ruleNoteKey = 'us_informal_2026';
      }
      // Harbor Maintenance Fee (HMF): 0.125% of goods value for US commercial ocean freight (no min floor or max cap; still applies when MPF is exempt)
      if (goodsTotal > 0 && shipmentType === 'commercial' && shippingMode === 'ocean') {
        hmfFee = goodsTotal * regime.hmfRate;
      }
      govProcessingFee = mpfFee + hmfFee;
      importTaxTotal = 0;
    } else if (regime.code === 'DE' || regime.code === 'FR' || regime.code === 'ES') {
      // EU 2026: <= EUR 150 pays flat EUR 3 customs duty per heading; Nov 1, 2026 adds active EUR 2/line EU Union Handling Fee on non-EU commercial B2C shipments of any value (included in VAT base)
      customsBase = cifValue;
      const isIntraEu = (origin === 'DE' || origin === 'IE');
      if (isIntraEu) {
        dutyTotal = 0;
        govProcessingFee = 0;
        importTaxTotal = goodsTotal === 0 ? 0 : cifValue * (regime.vatRate / 100);
        entryType = 'eu_intra';
        ruleNoteKey = 'eu_intra_customs_free';
      } else if (goodsTotal === 0) {
        dutyTotal = 0;
        govProcessingFee = 0;
        importTaxTotal = 0;
      } else {
        if (goodsTotal <= regime.euLowValueThreshold) {
          dutyTotal = regime.euFlatDutyPerHeading * tariffHeadings;
          entryType = 'eu_low_value';
          ruleNoteKey = 'eu_flat_3eur_2026';
        } else {
          dutyTotal = cifValue * ((baseDutyRate + extraTariffRate) / 100);
          entryType = 'eu_standard';
          ruleNoteKey = 'eu_standard_cif';
        }
        if (shipmentType === 'commercial' && !(euB2bExempt && goodsTotal > regime.euLowValueThreshold)) {
          govProcessingFee = regime.euHandlingFeePerHeading * tariffHeadings;
        }
        importTaxTotal = (cifValue + dutyTotal + govProcessingFee) * (regime.vatRate / 100);
      }
    } else if (regime.code === 'UK') {
      customsBase = cifValue;
      if (goodsTotal === 0) {
        dutyTotal = 0;
        importTaxTotal = 0;
      } else {
        if (goodsTotal <= regime.ukDutyThreshold) {
          dutyTotal = 0;
          entryType = 'uk_under_135';
          ruleNoteKey = 'uk_under_135_vat';
        } else {
          dutyTotal = cifValue * ((baseDutyRate + extraTariffRate) / 100);
          entryType = 'uk_standard';
          ruleNoteKey = 'uk_standard_cif';
        }
        importTaxTotal = (cifValue + dutyTotal) * (regime.vatRate / 100);
      }
    } else if (regime.code === 'AU') {
      if (goodsTotal === 0) {
        customsBase = 0;
        dutyTotal = 0;
        govProcessingFee = 0;
        importTaxTotal = 0;
      } else if (goodsTotal <= regime.auLowValueThreshold) {
        customsBase = goodsTotal;
        dutyTotal = 0;
        govProcessingFee = 0;
        importTaxTotal = cifValue * (regime.vatRate / 100);
        entryType = 'au_low_value';
        ruleNoteKey = 'au_under_1000_gst';
      } else {
        customsBase = goodsTotal;
        dutyTotal = goodsTotal * ((baseDutyRate + extraTariffRate) / 100);
        const ipc = goodsTotal >= 10000 ? regime.auIpcHigh : regime.auIpcMid;
        const bio = shippingMode === 'ocean' ? regime.auBioOcean : regime.auBioAir;
        govProcessingFee = ipc + bio;
        importTaxTotal = (cifValue + dutyTotal) * (regime.vatRate / 100);
        entryType = 'au_formal';
        ruleNoteKey = 'au_formal_over_1000';
      }
    } else if (regime.code === 'JP') {
      if (goodsTotal === 0) {
        customsBase = 0;
        dutyTotal = 0;
        importTaxTotal = 0;
      } else if (shipmentType === 'personal') {
        // Japan 60% personal-use rule (retail price * 0.60, excluding freight/insurance)
        customsBase = goodsTotal * regime.jpPersonalFactor;
        if (customsBase <= regime.jpExemptionThreshold) {
          dutyTotal = 0;
          importTaxTotal = 0;
          entryType = 'jp_personal_exempt';
          ruleNoteKey = 'jp_personal_exempt';
        } else {
          dutyTotal = customsBase * ((baseDutyRate + extraTariffRate) / 100);
          importTaxTotal = (customsBase + dutyTotal) * (regime.vatRate / 100);
          entryType = 'jp_personal_taxed';
          ruleNoteKey = 'jp_personal_60pct';
        }
      } else {
        // Japan Commercial import: 100% CIF + Duty + 10% JCT
        customsBase = cifValue;
        dutyTotal = cifValue * ((baseDutyRate + extraTariffRate) / 100);
        importTaxTotal = (cifValue + dutyTotal) * (regime.vatRate / 100);
        entryType = 'jp_commercial';
        ruleNoteKey = 'jp_commercial_cif';
      }
    }

    const totalFees = govProcessingFee + brokerFee;
    const customsAndTaxes = dutyTotal + importTaxTotal + totalFees;
    const totalLandedCost = goodsTotal + freightAndIns + customsAndTaxes;
    const landedCostPerUnit = totalLandedCost / quantity;

    const d = regime.decimals;
    const r = (v) => roundCurrency(v, d);

    // Profit & margin calculations if sellingPrice > 0
    const profitPerUnit = sellingPrice > 0 ? sellingPrice - landedCostPerUnit : 0;
    const netMarginPct = sellingPrice > 0 ? (profitPerUnit / sellingPrice) * 100 : 0;
    const totalProfit = profitPerUnit * quantity;
    const effectiveBorderOverheadPct = goodsTotal > 0 ? (customsAndTaxes / goodsTotal) * 100 : 0;

    return {
      destination: regime.code,
      currency: regime.currency,
      symbol: regime.symbol,
      decimals: d,
      shippingMode,
      incoterm,
      quantity,
      entryType,
      ruleNoteKey,
      goodsTotal: r(goodsTotal),
      freightAndIns: r(freightAndIns),
      customsBase: r(customsBase),
      dutyTotal: r(dutyTotal),
      importTaxTotal: r(importTaxTotal),
      mpfFee: r(mpfFee),
      hmfFee: r(hmfFee),
      govProcessingFee: r(govProcessingFee),
      brokerFee: r(brokerFee),
      totalFees: r(totalFees),
      customsAndTaxes: r(customsAndTaxes),
      totalLandedCost: r(totalLandedCost),
      landedCostPerUnit: r(landedCostPerUnit),
      effectiveBorderOverheadPct: roundCurrency(effectiveBorderOverheadPct, 1),
      sellingPrice: r(sellingPrice),
      profitPerUnit: r(profitPerUnit),
      netMarginPct: roundCurrency(netMarginPct, 1),
      totalProfit: r(totalProfit),
      // Percentage shares of total landed cost for stacked bar visualization
      shares: totalLandedCost > 0 ? {
        goods: roundCurrency((goodsTotal / totalLandedCost) * 100, 1),
        freight: roundCurrency((freightAndIns / totalLandedCost) * 100, 1),
        duty: roundCurrency((dutyTotal / totalLandedCost) * 100, 1),
        tax: roundCurrency((importTaxTotal / totalLandedCost) * 100, 1),
        fees: roundCurrency((totalFees / totalLandedCost) * 100, 1)
      } : { goods: 0, freight: 0, duty: 0, tax: 0, fees: 0 }
    };
  }

  /**
   * Compare shipping 1 unit at a time (DTC single parcel) vs consolidating N units into 1 bulk shipment.
   * Assumes bulk freight scales sub-linearly (~35% per extra unit efficiency) and shares 1 customs clearance entry.
   */
  function compareParcelVsBulk(input, bulkQty) {
    const qty = Math.max(10, Math.floor(clampNum(bulkQty, 50)));
    const inQty = Math.max(1, Math.floor(clampNum(input.quantity, 1)));
    const reg = REGIMES[input.destination] || REGIMES.US;
    const defaultParcelShip = input.destination === 'JP' ? 1800 : 12;
    const rawInShip = clampNum(input.shipping, 0);
    const rawInIns = clampNum(input.insurance, 0);
    const inIncoterm = (input.incoterm === 'CIF' || input.incoterm === 'DDP' || input.incoterm === 'EXW') ? input.incoterm : 'FOB';
    const inShip = (inIncoterm === 'CIF' || inIncoterm === 'DDP') ? 0 : rawInShip;
    const inIns = (inIncoterm === 'CIF' || inIncoterm === 'DDP') ? 0 : rawInIns;
    const inBroker = inIncoterm === 'DDP' ? 0 : clampNum(input.brokerFee, 0);
    const shippingMode = input.shippingMode === 'ocean' ? 'ocean' : 'air';

    if (inIncoterm === 'DDP') {
      const ddpRes = calculateLandedCost(Object.assign({}, input, { quantity: qty, incoterm: 'DDP' }));
      return {
        bulkQty: qty,
        singleUnitLanded: ddpRes.landedCostPerUnit,
        bulkUnitLanded: ddpRes.landedCostPerUnit,
        savingsPerUnit: 0,
        savingsTotal: 0,
        currency: ddpRes.currency,
        symbol: ddpRes.symbol,
        decimals: ddpRes.decimals
      };
    }

    let singleShip, singleIns, singleBroker, bulkShipping, bulkIns, bulkBroker;
    if (inQty === 1) {
      singleShip = inShip > 0 ? inShip : defaultParcelShip;
      singleIns = inIns;
      singleBroker = inBroker;
      bulkShipping = (singleShip + singleIns) * qty * 0.32;
      bulkIns = singleIns * qty * 0.5;
      bulkBroker = inBroker * 2.5;
    } else {
      bulkShipping = inShip > 0 ? inShip * (qty / inQty) : defaultParcelShip * qty * 0.32;
      bulkIns = inIns * (qty / inQty);
      bulkBroker = inBroker;
      singleShip = Math.max(defaultParcelShip, (inShip / inQty) / 0.32);
      singleIns = inIns / inQty;
      singleBroker = reg.defaultBrokerFee;
    }

    const singleResult = calculateLandedCost(Object.assign({}, input, {
      quantity: 1,
      shippingMode: 'air',
      shipping: singleShip,
      insurance: singleIns,
      brokerFee: singleBroker
    }));

    const bulkResult = calculateLandedCost(Object.assign({}, input, {
      quantity: qty,
      shippingMode,
      shipping: bulkShipping,
      insurance: bulkIns,
      brokerFee: bulkBroker
    }));

    const savingsPerUnit = roundCurrency(singleResult.landedCostPerUnit - bulkResult.landedCostPerUnit, singleResult.decimals);
    const savingsTotal = roundCurrency(savingsPerUnit * qty, singleResult.decimals);

    return {
      bulkQty: qty,
      singleUnitLanded: singleResult.landedCostPerUnit,
      bulkUnitLanded: bulkResult.landedCostPerUnit,
      savingsPerUnit,
      savingsTotal,
      currency: singleResult.currency,
      symbol: singleResult.symbol,
      decimals: singleResult.decimals
    };
  }

  return {
    REGIMES,
    calculateLandedCost,
    compareParcelVsBulk
  };
}));
