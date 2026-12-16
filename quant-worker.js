/* Web Worker for off-main-thread Quant & Monte Carlo execution */
/* global importScripts, QuantWasm */
try {
  importScripts("./wasm-bridge.js");
} catch (_) {
  // Fallback if loaded in restricted environment
}

self.onmessage = async function (event) {
  const msg = event && event.data ? event.data : {};
  const id = msg.id;
  const task = msg.task;
  const payload = msg.payload || {};

  try {
    if (typeof QuantWasm !== "undefined" && typeof QuantWasm.ready === "function") {
      await QuantWasm.ready();
    }

    let result = null;
    if (task === "tennisMatchProb" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.tennisMatchProb(payload.pPoint, payload.bestOf5);
    } else if (task === "log5WinProb" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.log5WinProb(payload.pA, payload.pB);
    } else if (task === "brierScore" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.brierScore(payload.preds || [], payload.outcomes || []);
    } else if (task === "logLoss" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.logLoss(payload.preds || [], payload.outcomes || []);
    } else if (task === "expectedCalibrationError" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.expectedCalibrationError(payload.preds || [], payload.outcomes || [], payload.numBins || 5);
    } else if (task === "solvePortfolioKelly" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.solvePortfolioKelly(payload.bets || [], payload.maxGrossExposure || 0.25, payload.mult || 0.25);
    } else if (task === "simulateCorrelatedPropsT" && typeof QuantWasm !== "undefined") {
      result = QuantWasm.simulateCorrelatedPropsT(
        payload.legProbs || [],
        payload.corrMatrix || [],
        payload.trials || 2000,
        payload.df || 6,
        payload.seed || 1337
      );
    } else if (task === "ping") {
      result = { ok: true, mode: typeof QuantWasm !== "undefined" ? QuantWasm.mode() : "worker" };
    } else {
      throw new Error("Unknown worker task: " + String(task));
    }

    self.postMessage({ id: id, ok: true, result: result });
  } catch (err) {
    self.postMessage({ id: id, ok: false, error: err && err.message ? err.message : String(err) });
  }
};
