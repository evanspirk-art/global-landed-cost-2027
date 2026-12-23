/**
 * GlobalCostCalc — 2026/2027 E-Commerce Marketplace Fee & Net Profit Margin Engine
 * Pure ES6, deterministic, zero external dependencies, 100% client-side.
 * Includes Jan 15, 2027 US Amazon FBA average +$0.19/unit fulfillment fee update ($5.40 -> $5.59 benchmark).
 *
 * Compares 4 selling channels side-by-side from identical retail price & landed unit cost:
 * 1. Amazon FBA (Referral %, FBA fulfillment/storage fee, Refund/returns drag %, Ad spend TACoS %)
 * 2. Shopify Store DTC (Payment processing % + fixed, Shipping/fulfillment cost, Ad spend CAC %)
 * 3. Etsy (6.5% transaction fee, Payment processing % + fixed, Listing fee, Optional 15% Offsite Ads, Shipping)
 * 4. TikTok Shop (Referral commission %, Shipping/fulfillment cost, Affiliate/creator commission %)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MarketplaceFeeEngine = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PRESETS = {
    US_MKT: {
      country: 'US', currency: 'USD', decimals: 2,
      sellingPrice: 59, landedCost: 16, monthlyUnits: 200,
      amazonReferralPct: 15.0, amazonFbaFee: 5.59, amazonRefundPct: 3.0, amazonTacosPct: 10.0,
      shopifyPayPct: 2.9, shopifyPayFixed: 0.30, shopifyShipCost: 6.80, shopifyCacPct: 18.0,
      etsyTxPct: 6.5, etsyPayPct: 3.0, etsyPayFixed: 0.25, etsyListingFee: 0.20, etsyOffsiteAds: false, etsyOffsitePct: 15.0, etsyShipCost: 6.80,
      tiktokReferralPct: 6.0, tiktokShipCost: 6.80, tiktokAffiliatePct: 10.0
    },
    DE_MKT: {
      country: 'DE', currency: 'EUR', decimals: 2,
      sellingPrice: 55, landedCost: 15, monthlyUnits: 200,
      amazonReferralPct: 15.0, amazonFbaFee: 4.90, amazonRefundPct: 3.0, amazonTacosPct: 10.0,
      shopifyPayPct: 1.9, shopifyPayFixed: 0.25, shopifyShipCost: 5.90, shopifyCacPct: 18.0,
      etsyTxPct: 6.5, etsyPayPct: 4.0, etsyPayFixed: 0.30, etsyListingFee: 0.19, etsyOffsiteAds: false, etsyOffsitePct: 15.0, etsyShipCost: 5.90,
      tiktokReferralPct: 7.0, tiktokShipCost: 5.90, tiktokAffiliatePct: 10.0
    },
    ES_MKT: {
      country: 'ES', currency: 'EUR', decimals: 2,
      sellingPrice: 49, landedCost: 13, monthlyUnits: 200,
      amazonReferralPct: 15.0, amazonFbaFee: 4.70, amazonRefundPct: 3.0, amazonTacosPct: 10.0,
      shopifyPayPct: 1.9, shopifyPayFixed: 0.25, shopifyShipCost: 5.50, shopifyCacPct: 18.0,
      etsyTxPct: 6.5, etsyPayPct: 4.0, etsyPayFixed: 0.30, etsyListingFee: 0.19, etsyOffsiteAds: false, etsyOffsitePct: 15.0, etsyShipCost: 5.50,
      tiktokReferralPct: 7.0, tiktokShipCost: 5.50, tiktokAffiliatePct: 10.0
    },
    FR_MKT: {
      country: 'FR', currency: 'EUR', decimals: 2,
      sellingPrice: 52, landedCost: 14, monthlyUnits: 200,
      amazonReferralPct: 15.0, amazonFbaFee: 4.90, amazonRefundPct: 3.0, amazonTacosPct: 10.0,
      shopifyPayPct: 1.9, shopifyPayFixed: 0.25, shopifyShipCost: 5.80, shopifyCacPct: 18.0,
      etsyTxPct: 6.5, etsyPayPct: 4.0, etsyPayFixed: 0.30, etsyListingFee: 0.19, etsyOffsiteAds: false, etsyOffsitePct: 15.0, etsyShipCost: 5.80,
      tiktokReferralPct: 7.0, tiktokShipCost: 5.80, tiktokAffiliatePct: 10.0
    },
    JP_MKT: {
      country: 'JP', currency: 'JPY', decimals: 0,
      sellingPrice: 6800, landedCost: 1900, monthlyUnits: 200,
      amazonReferralPct: 15.0, amazonFbaFee: 680, amazonRefundPct: 2.5, amazonTacosPct: 10.0,
      shopifyPayPct: 3.4, shopifyPayFixed: 0, shopifyShipCost: 750, shopifyCacPct: 18.0,
      etsyTxPct: 6.5, etsyPayPct: 3.5, etsyPayFixed: 40, etsyListingFee: 30, etsyOffsiteAds: false, etsyOffsitePct: 15.0, etsyShipCost: 750,
      tiktokReferralPct: 7.0, tiktokShipCost: 750, tiktokAffiliatePct: 10.0
    }
  };

  function clamp(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    if (n < min) return min;
    if (typeof max === 'number' && n > max) return max;
    return n;
  }

  function rnd(v, d) {
    const f = Math.pow(10, d || 0);
    return Math.round((v + Number.EPSILON) * f) / f;
  }

  function buildChannel(id, P, C, N, platformFees, fulfillmentFees, marketingFees, fixedSum, varPctSum, dec) {
    const totalFees = platformFees + fulfillmentFees + marketingFees;
    const netProfit = P - C - totalFees;
    const netMarginPct = P > 0 ? (netProfit / P) * 100 : 0;
    const monthlyNetProfit = netProfit * N;
    const denom = 1 - (varPctSum / 100);
    const breakEvenPrice = denom > 0.01 ? (C + fixedSum) / denom : null;

    // Shares as % of selling price for stacked bar (clamped so negative profit displays cleanly)
    const base = P > 0 ? P : 1;
    const cogsPct = Math.min(100, (C / base) * 100);
    const platPct = Math.min(100 - cogsPct, (platformFees / base) * 100);
    const shipPct = Math.min(100 - cogsPct - platPct, (fulfillmentFees / base) * 100);
    const mktPct = Math.min(100 - cogsPct - platPct - shipPct, (marketingFees / base) * 100);
    const profPct = netProfit > 0 ? Math.max(0, 100 - cogsPct - platPct - shipPct - mktPct) : 0;

    return {
      id,
      platformFees: rnd(platformFees, dec),
      fulfillmentFees: rnd(fulfillmentFees, dec),
      marketingFees: rnd(marketingFees, dec),
      totalFees: rnd(totalFees, dec),
      netProfit: rnd(netProfit, dec),
      netMarginPct: rnd(netMarginPct, 1),
      monthlyNetProfit: rnd(monthlyNetProfit, 0),
      breakEvenPrice: breakEvenPrice !== null ? rnd(breakEvenPrice, dec) : null,
      shares: {
        cogs: rnd(cogsPct, 1),
        platform: rnd(platPct, 1),
        ship: rnd(shipPct, 1),
        mkt: rnd(mktPct, 1),
        profit: rnd(profPct, 1)
      }
    };
  }

  function calculateMarketplaceMargins(inp) {
    const currency = inp.currency || 'USD';
    const dec = currency === 'JPY' ? 0 : 2;
    const P = clamp(inp.sellingPrice, 0, 10000000);
    const C = clamp(inp.landedCost, 0, 10000000);
    const N = Math.max(1, Math.floor(clamp(inp.monthlyUnits, 1, 1000000)));

    // 1. Amazon FBA
    const amzRefPct = clamp(inp.amazonReferralPct, 0, 60);
    const amzFba = clamp(inp.amazonFbaFee, 0, 1000000);
    const amzRefndPct = clamp(inp.amazonRefundPct, 0, 50);
    const amzTacosPct = clamp(inp.amazonTacosPct, 0, 80);
    const amazon = buildChannel(
      'amazon', P, C, N,
      P * (amzRefPct / 100),
      amzFba,
      P * ((amzRefndPct + amzTacosPct) / 100),
      amzFba,
      amzRefPct + amzRefndPct + amzTacosPct,
      dec
    );

    // 2. Shopify Store (DTC)
    const shpPayPct = clamp(inp.shopifyPayPct, 0, 20);
    const shpPayFix = clamp(inp.shopifyPayFixed, 0, 10000);
    const shpShip = clamp(inp.shopifyShipCost, 0, 1000000);
    const shpCacPct = clamp(inp.shopifyCacPct, 0, 80);
    const shopify = buildChannel(
      'shopify', P, C, N,
      (P * (shpPayPct / 100)) + shpPayFix,
      shpShip,
      P * (shpCacPct / 100),
      shpPayFix + shpShip,
      shpPayPct + shpCacPct,
      dec
    );

    // 3. Etsy
    const etsyTxPct = clamp(inp.etsyTxPct, 0, 40);
    const etsyPayPct = clamp(inp.etsyPayPct, 0, 20);
    const etsyPayFix = clamp(inp.etsyPayFixed, 0, 10000);
    const etsyList = clamp(inp.etsyListingFee, 0, 10000);
    const etsyOffOn = Boolean(inp.etsyOffsiteAds);
    const etsyOffPct = etsyOffOn ? clamp(inp.etsyOffsitePct, 0, 30) : 0;
    const etsyShip = clamp(inp.etsyShipCost, 0, 1000000);
    const etsy = buildChannel(
      'etsy', P, C, N,
      (P * ((etsyTxPct + etsyPayPct) / 100)) + etsyPayFix + etsyList,
      etsyShip,
      P * (etsyOffPct / 100),
      etsyPayFix + etsyList + etsyShip,
      etsyTxPct + etsyPayPct + etsyOffPct,
      dec
    );

    // 4. TikTok Shop
    const ttRefPct = clamp(inp.tiktokReferralPct, 0, 40);
    const ttShip = clamp(inp.tiktokShipCost, 0, 1000000);
    const ttAffPct = clamp(inp.tiktokAffiliatePct, 0, 60);
    const tiktok = buildChannel(
      'tiktok', P, C, N,
      P * (ttRefPct / 100),
      ttShip,
      P * (ttAffPct / 100),
      ttShip,
      ttRefPct + ttAffPct,
      dec
    );

    const channels = [amazon, shopify, etsy, tiktok];
    let best = channels[0];
    for (let i = 1; i < channels.length; i++) {
      if (channels[i].netProfit > best.netProfit) best = channels[i];
    }

    return {
      currency,
      decimals: dec,
      sellingPrice: rnd(P, dec),
      landedCost: rnd(C, dec),
      monthlyUnits: N,
      channels,
      byId: { amazon, shopify, etsy, tiktok },
      bestChannelId: best.id,
      bestNetProfit: best.netProfit,
      bestNetMarginPct: best.netMarginPct,
      bestMonthlyNetProfit: best.monthlyNetProfit
    };
  }

  return { PRESETS, calculateMarketplaceMargins };
}));
