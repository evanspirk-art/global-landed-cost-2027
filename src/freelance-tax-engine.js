/**
 * GlobalCostCalc — 2026 / 2027 Global Freelancer & Self-Employed Take-Home Tax Engine
 * Pure ES6, deterministic, 100% client-side.
 *
 * Verified 2026 & 2027 Frameworks:
 * - US (1099 Self-Employed): SE Tax 15.3% on 92.35% net profit (12.4% SS capped at $192,300 in 2027 / $184,500 in 2026
 *   + 2.9% Medicare + 0.9% Additional Medicare above $200k/$250k), 50% standard SE tax deduction,
 *   IRS standard deduction (2027 Rev. Proc. 2026-35: $16,600 Single / $33,200 MFJ; 2026: $16,100 / $32,200),
 *   progressive federal brackets + optional 20% Section 199A QBI capped at taxable income before QBI + state tax %.
 * - UK (Sole Trader 2026/27 & 2027/28 HMRC, England/Wales/NI): Personal Allowance £12,570 frozen (tapered £1 per £2 above £100,000,
 *   £0 at £125,140), earned/trading Income Tax 20%/40%/45%, Class 4 NIC 6% (£12,570–£50,270) + 2% above £50,270.
 *   Note: Making Tax Digital (MTD) expands to qualifying incomes >= £30,000 on April 6, 2027.
 * - Spain (Autónomo): 15-bracket ingresos reales cuota rolled over for 2027 under RDL 46/2026 with MEI 0.9% -> 1.0%
 *   (2026: €205.88–€607.35/mo, Tarifa Plana €88.64/mo; 2027: scaled by 31.60/31.50, Tarifa Plana €89.51/mo) + progressive IRPF.
 * - France (Micro-Entrepreneur): Flat URSSAF on gross revenue: BIC goods 12.3%, BIC services 21.2%, BNC SSI 25.6%,
 *   BNC CIPAV 23.2% (50% ACRE discount toggle) + IR estimate. Jan 1, 2027: platform withholding & €4,075 PMSS.
 * - Germany (Freiberufler): Grundfreibetrag €12,564 (2027) / €12,348 (2026), progressive Einkommensteuer estimate + health/pension input.
 * - Japan (Kojin Jigyonushi): Optional Blue Return (Ao-iro ¥650,000) + basic deduction ¥480,000,
 *   progressive national income tax (incl. 2.1% reconstruction surtax) + 10% resident tax + estimated NHI/pension.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FreelanceTaxEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const COUNTRIES = {
    US: { code: 'US', currency: 'USD', decimals: 0, defaultGross: 95000, defaultExpenses: 12000, defaultExtraPct: 5.0, defaultMonthlyHealth: 450, workHoursYear: 1840 },
    GB: { code: 'GB', currency: 'GBP', decimals: 0, defaultGross: 55000, defaultExpenses: 5000, defaultExtraPct: 0, defaultMonthlyHealth: 0, workHoursYear: 1760 },
    ES: { code: 'ES', currency: 'EUR', decimals: 0, defaultGross: 48000, defaultExpenses: 6000, defaultExtraPct: 0, defaultMonthlyHealth: 0, workHoursYear: 1760 },
    FR: { code: 'FR', currency: 'EUR', decimals: 0, defaultGross: 55000, defaultExpenses: 5000, defaultExtraPct: 0, defaultMonthlyHealth: 0, workHoursYear: 1680 },
    DE: { code: 'DE', currency: 'EUR', decimals: 0, defaultGross: 75000, defaultExpenses: 8000, defaultExtraPct: 0, defaultMonthlyHealth: 680, workHoursYear: 1720 },
    JP: { code: 'JP', currency: 'JPY', decimals: 0, defaultGross: 7500000, defaultExpenses: 1200000, defaultExtraPct: 0, defaultMonthlyHealth: 45000, workHoursYear: 1800 }
  };

  // Spain 2026 15-bracket monthly cuota minima approximation (real-income brackets, EUR/mo net, 31.50% incl. 0.9% MEI)
  const ES_BRACKETS_2026 = [
    { maxNetMo: 670, cuota: 205.88 },
    { maxNetMo: 900, cuota: 226.47 },
    { maxNetMo: 1166.7, cuota: 267.65 },
    { maxNetMo: 1300, cuota: 299.56 },
    { maxNetMo: 1500, cuota: 302.68 },
    { maxNetMo: 1700, cuota: 302.68 },
    { maxNetMo: 1850, cuota: 358.85 },
    { maxNetMo: 2030, cuota: 380.69 },
    { maxNetMo: 2330, cuota: 402.54 },
    { maxNetMo: 2760, cuota: 433.74 },
    { maxNetMo: 3190, cuota: 464.95 },
    { maxNetMo: 3620, cuota: 496.15 },
    { maxNetMo: 4050, cuota: 527.36 },
    { maxNetMo: 6000, cuota: 558.56 },
    { maxNetMo: Infinity, cuota: 607.35 }
  ];

  // France URSSAF rates & micro-fiscal standard abatements
  const FR_ACTIVITIES = {
    bnc_ssi: { urssaf: 0.256, abatement: 0.34, vlRate: 0.022 },
    bnc_cipav: { urssaf: 0.232, abatement: 0.34, vlRate: 0.022 },
    bic_service: { urssaf: 0.212, abatement: 0.50, vlRate: 0.017 },
    bic_goods: { urssaf: 0.123, abatement: 0.71, vlRate: 0.010 }
  };

  function clamp(v, min) { const n = Number(v); return (!Number.isFinite(n) || n < min) ? min : n; }
  function rnd(v, d) { const f = Math.pow(10, d || 0); return Math.round((v + Number.EPSILON) * f) / f; }

  function calcProgressive(taxable, bands) {
    if (taxable <= 0) return 0;
    let tax = 0, prev = 0;
    for (let i = 0; i < bands.length; i++) {
      const cap = bands[i][0], rate = bands[i][1];
      if (taxable <= prev) break;
      tax += (Math.min(taxable, cap) - prev) * rate;
      prev = cap;
    }
    return tax;
  }

  function calculateFreelanceTax(inp) {
    const c = COUNTRIES[inp.country] || COUNTRIES.US;
    const taxYear = String(inp.taxYear) === '2026' ? '2026' : '2027';
    const is2027 = taxYear === '2027';
    const gross = clamp(inp.grossAnnual, 0);
    const expenses = Math.min(gross, clamp(inp.expensesAnnual, 0));
    const netBeforeTax = Math.max(0, gross - expenses);
    const specialRelief = Boolean(inp.specialRelief);
    const stateOrLocalPct = clamp(inp.extraTaxPct, 0);
    const monthlyHealth = clamp(inp.monthlyHealth, 0);
    const frType = FR_ACTIVITIES[inp.frActivity] ? inp.frActivity : 'bnc_ssi';
    const usFiling = inp.usFiling === 'mfj' ? 'mfj' : 'single';
    const rawHrs = Number(inp.billableHours);
    const billableHours = (Number.isFinite(rawHrs) && rawHrs > 0) ? Math.max(100, rawHrs) : c.workHoursYear;

    let socialSecurity = 0;
    let incomeTax = 0;
    let extraTax = 0;
    let healthAnnual = monthlyHealth * 12;
    let ruleNoteKey = 'us_1099';

    if (c.code === 'US') {
      const isMfj = usFiling === 'mfj';
      const ssCap = is2027 ? 192300 : 184500;
      const seBase = netBeforeTax * 0.9235;
      const ssPart = Math.min(seBase, ssCap) * 0.124;
      const medPart = seBase * 0.029;
      const addMedPart = Math.max(0, seBase - (isMfj ? 250000 : 200000)) * 0.009;
      socialSecurity = ssPart + medPart + addMedPart;
      const halfSE = (ssPart + medPart) * 0.5;
      const stdDed = is2027 ? (isMfj ? 33200 : 16600) : (isMfj ? 32200 : 16100);
      const agi = Math.max(0, netBeforeTax - halfSE - healthAnnual);
      const preQbiTaxable = Math.max(0, agi - stdDed);
      const qbiBase = Math.max(0, netBeforeTax - halfSE - healthAnnual);
      const qbi = specialRelief ? Math.min(qbiBase, preQbiTaxable) * 0.20 : 0;
      const taxableFed = Math.max(0, preQbiTaxable - qbi);
      const bands = is2027
        ? (isMfj
          ? [[25600, 0.10], [104050, 0.12], [218250, 0.22], [416650, 0.24], [529100, 0.32], [793650, 0.35], [Infinity, 0.37]]
          : [[12800, 0.10], [52025, 0.12], [109125, 0.22], [208325, 0.24], [264550, 0.32], [661375, 0.35], [Infinity, 0.37]])
        : (isMfj
          ? [[24800, 0.10], [100800, 0.12], [211400, 0.22], [403550, 0.24], [512450, 0.32], [768700, 0.35], [Infinity, 0.37]]
          : [[12400, 0.10], [50400, 0.12], [105700, 0.22], [201775, 0.24], [256225, 0.32], [640600, 0.35], [Infinity, 0.37]]);
      incomeTax = calcProgressive(taxableFed, bands);
      extraTax = Math.max(0, agi) * (stateOrLocalPct / 100);
      ruleNoteKey = specialRelief ? (isMfj ? 'us_1099_mfj_qbi' : 'us_1099_qbi') : (isMfj ? 'us_1099_mfj' : 'us_1099');
    } else if (c.code === 'GB') {
      // 2026/27 & 2027/28 HMRC Sole Trader (England/Wales/NI): PA £12,570 tapered £1 per £2 above £100k (£0 at £125,140)
      const personalAllowance = Math.max(0, 12570 - Math.max(0, netBeforeTax - 100000) * 0.5);
      const taxableUK = Math.max(0, netBeforeTax - personalAllowance);
      incomeTax = calcProgressive(taxableUK, [
        [37700, 0.20], [125140, 0.40], [Infinity, 0.45]
      ]);
      // Class 4 NIC: 6% on profit £12,570–£50,270, 2% over £50,270 (mandatory Class 2 abolished Apr 2024)
      const nicBand1 = Math.max(0, Math.min(netBeforeTax, 50270) - 12570) * 0.06;
      const nicBand2 = Math.max(0, netBeforeTax - 50270) * 0.02;
      socialSecurity = nicBand1 + nicBand2;
      healthAnnual = 0; // NHS funded via taxes/NIC
      ruleNoteKey = personalAllowance < 12570 ? 'gb_taper' : 'gb_sole';
    } else if (c.code === 'ES') {
      const meiScale = is2027 ? (31.60 / 31.50) : 1.0;
      const netMo = (netBeforeTax * 0.93) / 12; // 7% gastos de difícil justificación
      if (specialRelief) {
        socialSecurity = (is2027 ? 89.51 : 88.64) * 12; // Tarifa Plana incl. MEI (0.9% in 2026, 1.0% in 2027)
        ruleNoteKey = 'es_tarifa_plana';
      } else {
        let cuotaMo = 607.35;
        for (let i = 0; i < ES_BRACKETS_2026.length; i++) {
          if (netMo <= ES_BRACKETS_2026[i].maxNetMo) { cuotaMo = ES_BRACKETS_2026[i].cuota; break; }
        }
        socialSecurity = cuotaMo * meiScale * 12;
        ruleNoteKey = 'es_ingresos_reales';
      }
      const ES_IRPF = [
        [12450, 0.19], [20200, 0.24], [35200, 0.30], [60000, 0.37], [300000, 0.45], [Infinity, 0.47]
      ];
      const irpfBase = Math.max(0, netBeforeTax - socialSecurity);
      incomeTax = Math.max(0, calcProgressive(irpfBase, ES_IRPF) - calcProgressive(Math.min(irpfBase, 5550), ES_IRPF));
      healthAnnual = 0; // Included in Autónomo cuota
    } else if (c.code === 'FR') {
      const act = FR_ACTIVITIES[frType];
      const urssafRate = specialRelief ? act.urssaf * 0.5 : act.urssaf;
      socialSecurity = gross * urssafRate; // Micro-entrepreneur pays URSSAF on gross turnover
      const taxableIR = Math.max(0, gross * (1 - act.abatement));
      incomeTax = calcProgressive(taxableIR, [
        [11497, 0.00], [29315, 0.11], [83823, 0.30], [180294, 0.41], [Infinity, 0.45]
      ]);
      healthAnnual = 0; // Covered inside URSSAF
      ruleNoteKey = specialRelief ? 'fr_acre' : 'fr_urssaf';
    } else if (c.code === 'DE') {
      // Freiberufler: no Gewerbesteuer, progressive Einkommensteuer above Grundfreibetrag (€12,564 in 2027 / €12,348 in 2026)
      const taxableDE = Math.max(0, netBeforeTax - healthAnnual * 0.8);
      const deBands = is2027
        ? [[12564, 0.00], [17800, 0.18], [70601, 0.31], [277825, 0.42], [Infinity, 0.45]]
        : [[12348, 0.00], [17443, 0.18], [68480, 0.31], [277825, 0.42], [Infinity, 0.45]];
      incomeTax = calcProgressive(taxableDE, deBands);
      socialSecurity = 0; // Health/pension tracked in healthAnnual for Freiberufler
      ruleNoteKey = specialRelief ? 'de_klein' : 'de_freiberufler';
    } else if (c.code === 'JP') {
      const blueDed = specialRelief ? 650000 : 100000;
      const basicDed = 480000;
      socialSecurity = healthAnnual; // NHI + Kokumin Nenkin combined estimate
      healthAnnual = 0;
      const taxableJP = Math.max(0, netBeforeTax - blueDed - basicDed - socialSecurity);
      incomeTax = calcProgressive(taxableJP, [
        [1950000, 0.05], [3300000, 0.10], [6950000, 0.20], [9000000, 0.23], [18000000, 0.33], [40000000, 0.40], [Infinity, 0.45]
      ]) * 1.021; // Includes 2.1% reconstruction surtax
      extraTax = taxableJP * 0.10; // 10% Japanese Resident Tax
      ruleNoteKey = specialRelief ? 'jp_blue' : 'jp_white';
    }

    const totalTaxesAndSocial = socialSecurity + incomeTax + extraTax + healthAnnual;
    const netTakeHomeAnnual = Math.max(0, netBeforeTax - totalTaxesAndSocial);
    const netTakeHomeMonthly = netTakeHomeAnnual / 12;
    const effectiveRatePct = gross > 0 ? (totalTaxesAndSocial / gross) * 100 : 0;
    const effectiveHourlyNet = netTakeHomeAnnual / billableHours;
    const taxSetAsideMonthly = totalTaxesAndSocial / 12;

    return {
      taxYear,
      country: c.code, currency: c.currency, decimals: c.decimals, ruleNoteKey,
      gross: rnd(gross), expenses: rnd(expenses), netBeforeTax: rnd(netBeforeTax),
      socialSecurity: rnd(socialSecurity), incomeTax: rnd(incomeTax),
      extraTax: rnd(extraTax), healthAnnual: rnd(healthAnnual),
      totalTaxesAndSocial: rnd(totalTaxesAndSocial),
      netTakeHomeAnnual: rnd(netTakeHomeAnnual),
      netTakeHomeMonthly: rnd(netTakeHomeMonthly),
      taxSetAsideMonthly: rnd(taxSetAsideMonthly),
      effectiveRatePct: rnd(effectiveRatePct, 1),
      effectiveHourlyNet: rnd(effectiveHourlyNet, c.code === 'JP' ? 0 : 2),
      shares: gross > 0 ? {
        takeHome: rnd((netTakeHomeAnnual / gross) * 100, 1),
        expenses: rnd((expenses / gross) * 100, 1),
        incomeTax: rnd(((incomeTax + extraTax) / gross) * 100, 1),
        social: rnd(((socialSecurity + healthAnnual) / gross) * 100, 1)
      } : { takeHome: 0, expenses: 0, incomeTax: 0, social: 0 }
    };
  }

  return { COUNTRIES, calculateFreelanceTax };
}));
