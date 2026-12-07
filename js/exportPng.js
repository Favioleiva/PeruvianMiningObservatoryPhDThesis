/**
 * One-click Cartographic Map PNG Export with title, active period, legend, and Chapter 2 citation.
 */

import { COLOR_LUT } from "./mapEngine.js";

export function exportMapPng(mapCanvas, { title, period, unit, lang, minLabel, maxLabel }) {
  const padTop = 58;
  const padBottom = 56;
  const out = document.createElement("canvas");
  out.width = mapCanvas.width;
  out.height = mapCanvas.height + padTop + padBottom;
  const ctx = out.getContext("2d");

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, out.width, out.height);

  // Header bar
  ctx.fillStyle = "#27313D";
  ctx.font = "bold 20px Inter, Segoe UI, sans-serif";
  ctx.fillText(title, 20, 28);

  ctx.fillStyle = "#C8102E";
  ctx.font = "bold 14px monospace";
  ctx.fillText(`${period}  |  ${unit}`, 20, 48);

  // Map frame
  ctx.drawImage(mapCanvas, 0, padTop);

  // Footer legend + attribution
  const fy = padTop + mapCanvas.height + 16;
  const grad = ctx.createLinearGradient(20, 0, 220, 0);
  grad.addColorStop(0, COLOR_LUT[0]);
  grad.addColorStop(0.5, COLOR_LUT[128]);
  grad.addColorStop(1, COLOR_LUT[255]);
  ctx.fillStyle = grad;
  ctx.fillRect(20, fy, 200, 10);
  ctx.fillStyle = "#525C6C";
  ctx.font = "11px monospace";
  ctx.fillText(minLabel, 20, fy + 24);
  ctx.textAlign = "right";
  ctx.fillText(maxLabel, 220, fy + 24);

  ctx.textAlign = "right";
  ctx.font = "11px Inter, Segoe UI, sans-serif";
  const srcText = lang === "es"
    ? "Fuente: Observatorio Minero del Perú · Leiva (2026, Chapter 2) · 1,793 distritos (1993)"
    : "Source: Peruvian Mining Observatory · Leiva (2026, Chapter 2) · 1,793 districts (1993)";
  ctx.fillText(srcText, out.width - 20, fy + 22);

  const a = document.createElement("a");
  a.href = out.toDataURL("image/png");
  a.download = `PMO_Map_${period}.png`;
  a.click();
}
