(function (global) {
  "use strict";

  var wasmMod = null;
  var engineMode = "js-fallback";

  function hasValidNumber(x) {
    return typeof x === "number" && Number.isFinite(x) && x !== 0;
  }

  function clampProb(p) {
    if (typeof p !== "number" || !Number.isFinite(p)) return 0.5;
    return Math.max(0.0015, Math.min(0.9985, p));
  }

  function updateBadge(text, isWasm) {
    if (typeof document === "undefined") return;
    var badge = document.getElementById("wasmEngineBadge");
    if (!badge) return;
    badge.textContent = text;
    if (isWasm) {
      badge.className =
        "inline-flex items-center gap-1 rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300";
    } else {
      badge.className =
        "inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300";
    }
  }

  async function initWasm() {
    try {
      if (
        typeof window === "undefined" ||
        !window.location ||
        (window.location.protocol !== "http:" && window.location.protocol !== "https:")
      ) {
        updateBadge("⚡ Quant: JS (WASM-ready)", false);
        return false;
      }

      var probe = await fetch("./wasm-quant/pkg/kawaii_quant_wasm.js", { method: "HEAD" });
      if (!probe.ok) {
        updateBadge("⚡ Quant: JS (WASM-ready)", false);
        return false;
      }

      var mod = await import("./wasm-quant/pkg/kawaii_quant_wasm.js");
      if (typeof mod.default === "function") {
        await mod.default();
      }
      wasmMod = mod;
      engineMode = "rust-wasm";
      if (typeof mod.wasm_mount_leptos_status === "function") {
        var mounted = mod.wasm_mount_leptos_status("wasmEngineBadge");
        if (!mounted) {
          updateBadge("🦀 Leptos WASM Active", true);
        }
      } else {
        updateBadge("🦀 Rust/WASM Active", true);
      }
      return true;
    } catch (_err) {
      updateBadge("⚡ Quant: JS (WASM-ready)", false);
      return false;
    }
  }

  function impliedProb(american) {
    if (!hasValidNumber(american)) return null;
    if (wasmMod && typeof wasmMod.wasm_implied_prob === "function") {
      var v = wasmMod.wasm_implied_prob(american);
      return Number.isFinite(v) ? v : null;
    }
    if (global.QuantEngine && typeof global.QuantEngine.americanToProb === "function") {
      return global.QuantEngine.americanToProb(american);
    }
    return american > 0 ? 100 / (american + 100) : Math.abs(american) / (Math.abs(american) + 100);
  }

  function americanToDecimal(american) {
    if (!hasValidNumber(american)) return null;
    if (wasmMod && typeof wasmMod.wasm_american_to_decimal === "function") {
      var v = wasmMod.wasm_american_to_decimal(american);
      return Number.isFinite(v) ? v : null;
    }
    if (global.QuantEngine && typeof global.QuantEngine.americanToDecimal === "function") {
      return global.QuantEngine.americanToDecimal(american);
    }
    return american > 0 ? 1 + american / 100 : 1 + 100 / Math.abs(american);
  }

  function noVigTwoWay(awayOdds, homeOdds) {
    if (!hasValidNumber(awayOdds) || !hasValidNumber(homeOdds)) return null;
    if (wasmMod && typeof wasmMod.wasm_no_vig_two_way === "function") {
      var pair = wasmMod.wasm_no_vig_two_way(awayOdds, homeOdds);
      if (pair && pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])) {
        return [pair[0], pair[1]];
      }
    }
    var pa = impliedProb(awayOdds);
    var ph = impliedProb(homeOdds);
    if (pa == null || ph == null || pa + ph <= 0) return null;
    return [pa / (pa + ph), ph / (pa + ph)];
  }

  function noVigMultiWay(oddsList) {
    if (!Array.isArray(oddsList) || oddsList.length === 0) return [];
    var clean = oddsList.filter(function (o) {
      return hasValidNumber(o);
    });
    if (clean.length !== oddsList.length) return [];
    if (wasmMod && typeof wasmMod.wasm_no_vig_multi_way === "function") {
      var res = wasmMod.wasm_no_vig_multi_way(new Float64Array(clean));
      if (res && res.length === clean.length) {
        return Array.from(res);
      }
    }
    if (global.QuantEngine && typeof global.QuantEngine.powerNoVig === "function") {
      return global.QuantEngine.powerNoVig(clean);
    }
    var raw = clean.map(function (o) {
      return Math.max(1e-6, impliedProb(o) || 0.5);
    });
    var sum = raw.reduce(function (a, b) { return a + b; }, 0);
    return sum > 0 ? raw.map(function (p) { return clampProb(p / sum); }) : [];
  }

  function shinNoVig(oddsList) {
    if (!Array.isArray(oddsList) || oddsList.length === 0) return [];
    var clean = oddsList.filter(function (o) {
      return hasValidNumber(o);
    });
    if (clean.length !== oddsList.length) return [];
    if (wasmMod && typeof wasmMod.wasm_shin_no_vig === "function") {
      var res = wasmMod.wasm_shin_no_vig(new Float64Array(clean));
      if (res && res.length === clean.length) {
        return Array.from(res);
      }
    }
    if (global.QuantEngine && typeof global.QuantEngine.shinNoVig === "function") {
      return global.QuantEngine.shinNoVig(clean);
    }
    return noVigMultiWay(clean);
  }

  function kellyFraction(winProb, americanOdds, mult) {
    if (typeof winProb !== "number" || !Number.isFinite(winProb) || !hasValidNumber(americanOdds)) {
      return 0;
    }
    var m = typeof mult === "number" && Number.isFinite(mult) ? mult : 0.25;
    if (wasmMod && typeof wasmMod.wasm_kelly_fraction === "function") {
      var k = wasmMod.wasm_kelly_fraction(winProb, americanOdds, m);
      return Number.isFinite(k) ? k : 0;
    }
    var dec = americanToDecimal(americanOdds);
    if (dec == null || dec <= 1) return 0;
    var b = dec - 1;
    var full = (b * winProb - (1 - winProb)) / b;
    return Math.max(0, Math.min(0.25, full * m));
  }

  function expectedValue(winProb, americanOdds) {
    if (typeof winProb !== "number" || !Number.isFinite(winProb) || !hasValidNumber(americanOdds)) {
      return null;
    }
    if (wasmMod && typeof wasmMod.wasm_expected_value === "function") {
      var ev = wasmMod.wasm_expected_value(winProb, americanOdds);
      return Number.isFinite(ev) ? ev : null;
    }
    var dec = americanToDecimal(americanOdds);
    if (dec == null) return null;
    return winProb * (dec - 1) - (1 - winProb);
  }

  function spreadCoverProb(teamSpread, sport, expectedMargin, totalPts) {
    if (
      typeof teamSpread !== "number" ||
      !Number.isFinite(teamSpread) ||
      typeof expectedMargin !== "number" ||
      !Number.isFinite(expectedMargin)
    ) {
      return null;
    }
    var tot = typeof totalPts === "number" && Number.isFinite(totalPts) && totalPts > 0 ? totalPts : NaN;
    if (wasmMod && typeof wasmMod.wasm_spread_cover_prob === "function") {
      var p = wasmMod.wasm_spread_cover_prob(teamSpread, String(sport || "nba"), expectedMargin, tot);
      return Number.isFinite(p) ? p : null;
    }
    if (global.QuantEngine && typeof global.QuantEngine.spreadCoverProb === "function") {
      return global.QuantEngine.spreadCoverProb(teamSpread, sport, expectedMargin, Number.isFinite(tot) ? tot : null);
    }
    var sigma = String(sport || "").toLowerCase() === "nfl" ? 13.45 : 11.5;
    var z = (expectedMargin + teamSpread) / (sigma * Math.SQRT2);
    var t = 1 / (1 + 0.3275911 * Math.abs(z));
    var poly = (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t);
    var erf = 1 - poly * Math.exp(-z * z);
    var cdf = 0.5 * (1 + (z >= 0 ? erf : -erf));
    return clampProb(cdf);
  }

  function glicko2Step(r, rd, vol, rOpp, rdOpp, score) {
    if (wasmMod && typeof wasmMod.wasm_glicko2_step === "function") {
      var out = wasmMod.wasm_glicko2_step(r, rd, vol, rOpp, rdOpp, score);
      if (out && out.length === 3) {
        return { r: out[0], rd: out[1], vol: out[2] };
      }
    }
    if (global.QuantEngine && typeof global.QuantEngine.glicko2Step === "function") {
      return global.QuantEngine.glicko2Step(r, rd, vol, rOpp, rdOpp, score);
    }
    return { r: r, rd: rd, vol: vol };
  }

  function projectCappedSimplex(weights, cap) {
    if (!Array.isArray(weights) || weights.length === 0) return [];
    var c = typeof cap === "number" && Number.isFinite(cap) ? cap : 1.0;
    if (wasmMod && typeof wasmMod.wasm_project_capped_simplex === "function") {
      var res = wasmMod.wasm_project_capped_simplex(new Float64Array(weights), c);
      if (res && res.length === weights.length) {
        return Array.from(res);
      }
    }
    if (global.KellyOptimizer && typeof global.KellyOptimizer.projectCappedSimplex === "function") {
      return global.KellyOptimizer.projectCappedSimplex(weights, c);
    }
    var sum = weights.reduce(function (a, b) { return a + Math.max(0, b); }, 0);
    return sum > 0 ? weights.map(function (w) { return Math.min(c, Math.max(0, w) / sum); }) : weights.map(function () { return 0; });
  }

  function simulateCorrelatedPropsT(legProbs, corrMatrix, trials, df, seed) {
    if (!Array.isArray(legProbs) || legProbs.length === 0) return 0;
    var nTrials = typeof trials === "number" && trials > 0 ? Math.floor(trials) : 10000;
    var nu = typeof df === "number" && Number.isFinite(df) ? df : 6.0;
    var s = typeof seed === "number" && Number.isFinite(seed) ? (seed >>> 0) : 42;
    if (wasmMod && typeof wasmMod.wasm_simulate_correlated_props_t === "function") {
      var p = wasmMod.wasm_simulate_correlated_props_t(
        new Float64Array(legProbs),
        new Float64Array(corrMatrix || []),
        nTrials,
        nu,
        s
      );
      if (Number.isFinite(p)) return p;
    }
    if (global.SimModels && typeof global.SimModels.simulateCorrelatedPropsT === "function") {
      return global.SimModels.simulateCorrelatedPropsT(legProbs, corrMatrix, nTrials, nu, s);
    }
    return legProbs.reduce(function (acc, p) { return acc * clampProb(p); }, 1);
  }

  function parseEspnScoreboard(jsonInput, sport, league) {
    var jsonStr = typeof jsonInput === "string" ? jsonInput : JSON.stringify(jsonInput || {});
    if (wasmMod && typeof wasmMod.wasm_parse_espn_scoreboard === "function") {
      try {
        var raw = wasmMod.wasm_parse_espn_scoreboard(jsonStr, String(sport || ""), String(league || ""));
        return JSON.parse(raw);
      } catch (_e) {
        return [];
      }
    }
    try {
      var data = typeof jsonInput === "string" ? JSON.parse(jsonInput) : jsonInput;
      var events = (data && Array.isArray(data.events)) ? data.events : [];
      return events.reduce(function (acc, ev) {
        var id = ev && ev.id ? String(ev.id) : "";
        var comp = ev && Array.isArray(ev.competitions) ? ev.competitions[0] : null;
        var competitors = comp && Array.isArray(comp.competitors) ? comp.competitors : [];
        var home = competitors.find(function (c) { return c.homeAway === "home"; });
        var away = competitors.find(function (c) { return c.homeAway === "away"; });
        if (!id || !home || !away) return acc;
        var oddsObj = comp && Array.isArray(comp.odds) ? comp.odds[0] : null;
        function parseOdds(val) {
          if (typeof val === "number" && Number.isFinite(val) && val !== 0) return val;
          if (typeof val === "string") {
            var s = val.trim().toUpperCase();
            if (s === "EVEN" || s === "PK") return 100;
            var n = Number(s.replace(/\+/g, ""));
            if (Number.isFinite(n) && n !== 0) return n;
          }
          return null;
        }
        var homeMl = oddsObj ? parseOdds((oddsObj.homeTeamOdds && oddsObj.homeTeamOdds.moneyLine) ?? (oddsObj.moneyline && oddsObj.moneyline.home && oddsObj.moneyline.home.close && oddsObj.moneyline.home.close.odds)) : null;
        var awayMl = oddsObj ? parseOdds((oddsObj.awayTeamOdds && oddsObj.awayTeamOdds.moneyLine) ?? (oddsObj.moneyline && oddsObj.moneyline.away && oddsObj.moneyline.away.close && oddsObj.moneyline.away.close.odds)) : null;
        var homeSpread = oddsObj && typeof oddsObj.spread === "number" && Number.isFinite(oddsObj.spread) ? oddsObj.spread : null;
        var homeSpreadOdds = oddsObj ? parseOdds((oddsObj.homeTeamOdds && oddsObj.homeTeamOdds.spreadOdds) ?? (oddsObj.pointSpread && oddsObj.pointSpread.home && oddsObj.pointSpread.home.close && oddsObj.pointSpread.home.close.odds)) : null;
        var awaySpreadOdds = oddsObj ? parseOdds((oddsObj.awayTeamOdds && oddsObj.awayTeamOdds.spreadOdds) ?? (oddsObj.pointSpread && oddsObj.pointSpread.away && oddsObj.pointSpread.away.close && oddsObj.pointSpread.away.close.odds)) : null;
        var overUnder = oddsObj && typeof oddsObj.overUnder === "number" && Number.isFinite(oddsObj.overUnder) && oddsObj.overUnder > 0 ? oddsObj.overUnder : null;
        var state = ev.status && ev.status.type ? ev.status.type.state : "pre";
        acc.push({
          id: id,
          sport: String(sport || ""),
          league: String(league || "").toUpperCase(),
          away: away.team && away.team.abbreviation ? away.team.abbreviation : "AWY",
          home: home.team && home.team.abbreviation ? home.team.abbreviation : "HOM",
          away_full: (away.team && away.team.displayName) || (away.team && away.team.abbreviation) || "AWY",
          home_full: (home.team && home.team.displayName) || (home.team && home.team.abbreviation) || "HOM",
          away_ml: awayMl,
          home_ml: homeMl,
          home_spread: homeSpread,
          home_spread_odds: homeSpreadOdds,
          away_spread_odds: awaySpreadOdds,
          over_under: overUnder,
          is_live: state === "in",
          is_final: state === "post",
          away_score: away.score != null && !Number.isNaN(Number(away.score)) ? Number(away.score) : null,
          home_score: home.score != null && !Number.isNaN(Number(home.score)) ? Number(home.score) : null,
          status_text: (ev.status && ev.status.type && ev.status.type.shortDetail) || "Scheduled"
        });
        return acc;
      }, []);
    } catch (_e) {
      return [];
    }
  }

  function parseEspnCoreProps(jsonInput, gameId, sport, league, sportsbook) {
    var jsonStr = typeof jsonInput === "string" ? jsonInput : JSON.stringify(jsonInput || {});
    if (wasmMod && typeof wasmMod.wasm_parse_espn_core_props === "function") {
      try {
        var raw = wasmMod.wasm_parse_espn_core_props(
          jsonStr,
          String(gameId || ""),
          String(sport || ""),
          String(league || ""),
          String(sportsbook || "ESPN")
        );
        return JSON.parse(raw);
      } catch (_e) {
        return [];
      }
    }
    try {
      var data = typeof jsonInput === "string" ? JSON.parse(jsonInput) : jsonInput;
      var items = (data && Array.isArray(data.items)) ? data.items : [];
      return items.reduce(function (acc, item, idx) {
        var target = item && item.current && item.current.target;
        var line = target && typeof target.value === "number" && Number.isFinite(target.value) ? target.value : null;
        if (line == null) return acc;
        var overOdds = item.current && item.current.over && typeof item.current.over.american === "number" ? item.current.over.american : null;
        var underOdds = item.current && item.current.under && typeof item.current.under.american === "number" ? item.current.under.american : null;
        var athleteRef = item.athlete && item.athlete.$ref ? String(item.athlete.$ref) : "";
        var athleteMatch = athleteRef.match(/athletes\/(\d+)/);
        acc.push({
          id: String((item.id || (gameId + "_prop_" + idx))),
          game_id: String(gameId || ""),
          sport: String(sport || ""),
          league: String(league || "").toUpperCase(),
          player: (item.athlete && item.athlete.displayName) || item.displayName || "Player",
          athlete_id: athleteMatch ? athleteMatch[1] : null,
          market: (item.type && item.type.text) || "Prop",
          line: line,
          over_odds: overOdds,
          under_odds: underOdds,
          sportsbook: String(sportsbook || "ESPN")
        });
        return acc;
      }, []);
    } catch (_e) {
      return [];
    }
  }

  function runParityCheck() {
    var p = impliedProb(-110);
    var nv = noVigTwoWay(-110, -110);
    var k = kellyFraction(0.55, -110, 0.25);
    var mv = noVigMultiWay([-110, -110]);
    var cov = spreadCoverProb(-3.5, "nfl", 4.5, 47.5);
    return {
      mode: engineMode,
      impliedMinus110: p,
      noVigMinus110: nv,
      noVigMultiWayMinus110: mv,
      kellyQuarterAt55Pct: k,
      nflSpreadCover: cov,
      ok:
        p != null &&
        Math.abs(p - 110 / 210) < 1e-9 &&
        nv != null &&
        Math.abs(nv[0] - 0.5) < 1e-9 &&
        mv.length === 2 &&
        Math.abs(mv[0] - 0.5) < 1e-6 &&
        k > 0 &&
        cov != null &&
        cov > 0.5
    };
  }

  var initPromise = null;

  function tennisMatchProb(pPoint, bestOf5) {
    if (wasmMod && typeof wasmMod.wasm_tennis_match_prob === "function") {
      return wasmMod.wasm_tennis_match_prob(pPoint, !!bestOf5);
    }
    var p = Math.min(0.99, Math.max(0.01, Number(pPoint) || 0.5));
    var q = 1 - p;
    var p4 = Math.pow(p, 4);
    var denom = p * p + q * q;
    var deuce = denom > 1e-12 ? (p * p) / denom : 0.5;
    var pG = p4 * (1 + 4 * q + 10 * q * q) + 20 * Math.pow(p, 3) * Math.pow(q, 3) * deuce;
    var pS = pG * pG * (1 + 2 * (1 - pG));
    return bestOf5 ? Math.pow(pS, 3) * (1 + 3 * (1 - pS) + 6 * Math.pow(1 - pS, 2)) : pS * pS * (1 + 2 * (1 - pS));
  }

  function log5WinProb(pA, pB) {
    if (wasmMod && typeof wasmMod.wasm_log5_win_prob === "function") {
      return wasmMod.wasm_log5_win_prob(pA, pB);
    }
    var a = Math.min(0.99, Math.max(0.01, Number(pA) || 0.5));
    var b = Math.min(0.99, Math.max(0.01, Number(pB) || 0.5));
    var den = a + b - 2 * a * b;
    return Math.abs(den) < 1e-12 ? 0.5 : (a - a * b) / den;
  }

  function brierScore(preds, outcomes) {
    if (wasmMod && typeof wasmMod.wasm_brier_score === "function") {
      var v = wasmMod.wasm_brier_score(new Float64Array(preds), new Float64Array(outcomes));
      return Number.isFinite(v) ? v : null;
    }
    var n = Math.min(preds.length, outcomes.length);
    if (!n) return null;
    var sum = 0;
    for (var i = 0; i < n; i++) sum += Math.pow(preds[i] - outcomes[i], 2);
    return sum / n;
  }

  function statDispersionCv(market, sport) {
    if (wasmMod && typeof wasmMod.wasm_stat_dispersion_cv === "function") {
      return wasmMod.wasm_stat_dispersion_cv(String(market || ""), String(sport || ""));
    }
    var m = String(market || "").toLowerCase();
    if (m.indexOf("three") >= 0 || m.indexOf("3pt") >= 0) return 0.65;
    if (m.indexOf("point") >= 0 || m === "pts") return String(sport || "").toLowerCase() === "basketball" ? 0.34 : 0.42;
    return 0.45;
  }



  function solvePortfolioKelly(bets, maxGrossExposure, mult) {
    if (wasmMod && typeof wasmMod.wasm_solve_portfolio_kelly === "function") {
      try {
        return JSON.parse(wasmMod.wasm_solve_portfolio_kelly(JSON.stringify(bets || []), maxGrossExposure, mult));
      } catch (_) {}
    }
    if (global.QuantEngine && typeof global.QuantEngine.solvePortfolioKelly === "function") {
      return global.QuantEngine.solvePortfolioKelly(bets, maxGrossExposure, mult);
    }
    return [];
  }

  function runGameMonteCarlo(req) {
    if (wasmMod && typeof wasmMod.wasm_run_game_monte_carlo === "function") {
      try {
        return JSON.parse(wasmMod.wasm_run_game_monte_carlo(JSON.stringify(req || {})));
      } catch (_) {}
    }
    if (global.SimModels && typeof global.SimModels.runGameMonteCarloSimulator === "function") {
      return global.SimModels.runGameMonteCarloSimulator(req || {});
    }
    return null;
  }

  function logLoss(preds, outcomes) {
    if (wasmMod && typeof wasmMod.wasm_log_loss === "function") {
      var v = wasmMod.wasm_log_loss(new Float64Array(preds), new Float64Array(outcomes));
      return Number.isFinite(v) ? v : null;
    }
    var n = Math.min(preds.length, outcomes.length);
    if (!n) return null;
    var sum = 0;
    for (var i = 0; i < n; i++) {
      var p = Math.min(1 - 1e-6, Math.max(1e-6, preds[i]));
      var y = outcomes[i];
      sum -= y * Math.log(p) + (1 - y) * Math.log(1 - p);
    }
    return sum / n;
  }

  function expectedCalibrationError(preds, outcomes, numBins) {
    var bins = Math.max(2, Math.min(20, numBins || 5));
    if (wasmMod && typeof wasmMod.wasm_expected_calibration_error === "function") {
      var v = wasmMod.wasm_expected_calibration_error(new Float64Array(preds), new Float64Array(outcomes), bins);
      return Number.isFinite(v) ? v : null;
    }
    var n = Math.min(preds.length, outcomes.length);
    if (!n) return null;
    var counts = new Array(bins).fill(0), pSum = new Array(bins).fill(0), ySum = new Array(bins).fill(0);
    for (var i = 0; i < n; i++) {
      var p = Math.min(1, Math.max(0, preds[i]));
      var idx = Math.min(bins - 1, Math.floor(p * bins));
      counts[idx]++; pSum[idx] += p; ySum[idx] += outcomes[i];
    }
    var ece = 0;
    for (var b = 0; b < bins; b++) {
      if (counts[b] > 0) ece += (counts[b] / n) * Math.abs(pSum[b] / counts[b] - ySum[b] / counts[b]);
    }
    return ece;
  }

  function runMatchupBacktest(games, minEdge) {
    if (wasmMod && typeof wasmMod.wasm_run_matchup_backtest === "function") {
      try {
        return JSON.parse(wasmMod.wasm_run_matchup_backtest(JSON.stringify(games || []), minEdge));
      } catch (_) {}
    }
    return null;
  }

  function calibratePropProb(rawProb, temp, bias) {
    if (wasmMod && typeof wasmMod.wasm_calibrate_prop_prob === "function") {
      return wasmMod.wasm_calibrate_prop_prob(rawProb, temp, bias);
    }
    var p = clampProb(rawProb);
    var t = (typeof temp === "number" && Number.isFinite(temp) && temp > 0.05) ? temp : 1.0;
    var b = (typeof bias === "number" && Number.isFinite(bias)) ? bias : 0.0;
    var z = Math.log(p / (1 - p)) / t + b;
    return clampProb(1 / (1 + Math.exp(-z)));
  }

  var workerInstance = null;
  var workerSeq = 0;
  var workerPending = {};

  function getWorker() {
    if (workerInstance) return workerInstance;
    if (typeof Worker !== "function") return null;
    try {
      workerInstance = new Worker("./quant-worker.js");
      workerInstance.onmessage = function (ev) {
        var msg = ev && ev.data ? ev.data : {};
        var cb = workerPending[msg.id];
        if (!cb) return;
        delete workerPending[msg.id];
        if (msg.ok) cb.resolve(msg.result);
        else cb.reject(new Error(msg.error || "Worker error"));
      };
      workerInstance.onerror = function () {
        workerInstance = null;
      };
      return workerInstance;
    } catch (_) {
      return null;
    }
  }

  function runInWorker(task, payload) {
    var w = getWorker();
    if (w) {
      return new Promise(function (resolve, reject) {
        var id = ++workerSeq;
        workerPending[id] = { resolve: resolve, reject: reject };
        try {
          w.postMessage({ id: id, task: task, payload: payload || {} });
        } catch (err) {
          delete workerPending[id];
          reject(err);
        }
      });
    }
    if (task === "tennisMatchProb") return Promise.resolve(tennisMatchProb(payload.pPoint, payload.bestOf5));
    if (task === "log5WinProb") return Promise.resolve(log5WinProb(payload.pA, payload.pB));
    if (task === "brierScore") return Promise.resolve(brierScore(payload.preds || [], payload.outcomes || []));
    if (task === "logLoss") return Promise.resolve(logLoss(payload.preds || [], payload.outcomes || []));
    if (task === "expectedCalibrationError") return Promise.resolve(expectedCalibrationError(payload.preds || [], payload.outcomes || [], payload.numBins || 5));
    if (task === "solvePortfolioKelly") return Promise.resolve(solvePortfolioKelly(payload.bets || [], payload.maxGrossExposure || 0.25, payload.mult || 0.25));
    if (task === "simulateCorrelatedPropsT") return Promise.resolve(simulateCorrelatedPropsT(payload.legProbs || [], payload.corrMatrix || [], payload.trials || 2000, payload.df || 6, payload.seed || 1337));
    if (task === "ping") return Promise.resolve({ ok: true, mode: engineMode });
    return Promise.reject(new Error("Unknown task: " + String(task)));
  }

  function ready() {
    if (!initPromise) {
      initPromise = initWasm();
    }
    return initPromise;
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", ready);
    } else {
      ready();
    }
  }

  global.QuantWasm = {
    ready: ready,
    mode: function () {
      return engineMode;
    },
    impliedProb: impliedProb,
    americanToDecimal: americanToDecimal,
    noVigTwoWay: noVigTwoWay,
    noVigMultiWay: noVigMultiWay,
    shinNoVig: shinNoVig,
    kellyFraction: kellyFraction,
    expectedValue: expectedValue,
    spreadCoverProb: spreadCoverProb,
    glicko2Step: glicko2Step,
    projectCappedSimplex: projectCappedSimplex,
    simulateCorrelatedPropsT: simulateCorrelatedPropsT,
    parseEspnScoreboard: parseEspnScoreboard,
    parseEspnCoreProps: parseEspnCoreProps,
    tennisMatchProb: tennisMatchProb,
    log5WinProb: log5WinProb,
    brierScore: brierScore,
    statDispersionCv: statDispersionCv,
    solvePortfolioKelly: solvePortfolioKelly,
    runGameMonteCarlo: runGameMonteCarlo,
    logLoss: logLoss,
    expectedCalibrationError: expectedCalibrationError,
    runMatchupBacktest: runMatchupBacktest,
    calibratePropProb: calibratePropProb,
    runInWorker: runInWorker,
    runParityCheck: runParityCheck
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
