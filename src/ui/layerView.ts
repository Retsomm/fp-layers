// ============================================================
// 【計算層 - 上層】layerView.ts
// 把分層圖資料轉成 SVG/HTML 字串（純計算）
// renderLayerSvg  → 單一檔案的圖（片段，可重用）

// renderProjectHtml → 整個專案的報告（CLI 用）
// ============================================================
import { GraphNode } from "../analyzer/callGraph";

const NODE_W = 150, NODE_H = 44, GAP_X = 30, GAP_Y = 90, PAD = 40;

export interface FileGraph { fileName: string; nodes: GraphNode[]; }

/** 單一檔案的分層 SVG 片段 */
export function renderLayerSvg(nodes: GraphNode[]): string {
  if (nodes.length === 0) return `<p class="empty">（此檔沒有可分析的具名函式）</p>`;
  const maxLayer = Math.max(0, ...nodes.map(n => n.layer));

  const groupRows = (group: GraphNode[]): GraphNode[][] => {
    const rows: GraphNode[][] = [];
    for (let l = maxLayer; l >= 0; l--) {
      const row = group.filter(n => n.layer === l);
      if (row.length) rows.push(row);
    }
    return rows;
  };
  const actionRows = groupRows(nodes.filter(n => n.category === "action"));
  const calcRows   = groupRows(nodes.filter(n => n.category === "calculation"));
  const rows = [...actionRows, ...calcRows];

  const widest = Math.max(1, ...rows.map(r => r.length));
  const svgW = widest * (NODE_W + GAP_X) - GAP_X + PAD * 2 + 160;
  const svgH = Math.max(1, rows.length) * (NODE_H + GAP_Y) - GAP_Y + PAD * 2;

  const pos = new Map<string, { x: number; y: number }>();
  rows.forEach((row, rowIdx) => {
    const rowW = row.length * (NODE_W + GAP_X) - GAP_X;
    const startX = (svgW - rowW) / 2;
    row.forEach((n, i) => {
      pos.set(n.name, { x: startX + i * (NODE_W + GAP_X), y: PAD + rowIdx * (NODE_H + GAP_Y) });
    });
  });

  const layerOf = new Map(nodes.map(n => [n.name, n.layer]));
  const edges = nodes.flatMap(n => n.callsLocal.map(callee => {
    const from = pos.get(n.name)!, to = pos.get(callee);
    if (!to) return "";
    const x1 = from.x + NODE_W / 2, y1 = from.y + NODE_H;
    const x2 = to.x + NODE_W / 2,   y2 = to.y;
    const span = (layerOf.get(n.name) ?? 0) - (layerOf.get(callee) ?? 0);
    const long = span > 1;
    const midY = (y1 + y2) / 2;
    return `<path d="M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2 - 6}"
      fill="none" stroke="${long ? "#d29922" : "#888"}"
      stroke-width="1.6" ${long ? 'stroke-dasharray="6 4"' : ""} marker-end="url(#arrow)"/>`;
  })).join("");

  const boxes = nodes.map(n => {
    const p = pos.get(n.name);
    if (!p) return "";
    const color = n.category === "action" ? "#e5534b" : "#3fb950";
    const badge = n.calledByCount >= 2 ? ` ×${n.calledByCount}` : "";
    return `<g>
      <rect x="${p.x}" y="${p.y}" width="${NODE_W}" height="${NODE_H}" rx="8"
        fill="var(--bg-card,#222)" stroke="${color}" stroke-width="2.5"/>
      <text x="${p.x + NODE_W / 2}" y="${p.y + 19}" text-anchor="middle" class="fn">
        ${n.category === "action" ? "💥" : "🧮"} ${escapeHtml(n.name)}</text>
      <text x="${p.x + NODE_W / 2}" y="${p.y + 35}" text-anchor="middle" class="meta"
        fill="${color}">${n.category === "action" ? "動作" : "計算"}${badge}</text>
    </g>`;
  }).join("");

  const dividerRow = actionRows.length;
  const dividerY = PAD + dividerRow * (NODE_H + GAP_Y) - GAP_Y / 2;
  const zoneLabel = (rowIdx: number, text: string, color: string) => {
    const y = PAD + rowIdx * (NODE_H + GAP_Y);
    return `<text x="8" y="${y + 14}" class="guide" fill="${color}">${text}</text>`;
  };
  const guides =
    (actionRows.length ? zoneLabel(0, "💥 動作區（依賴時機/次數）", "#e5534b") : "") +
    (calcRows.length ? zoneLabel(dividerRow, "🧮 計算區（純函式・可重用）", "#3fb950") : "") +
    (actionRows.length && calcRows.length
      ? `<line x1="0" y1="${dividerY}" x2="${svgW}" y2="${dividerY}"
           stroke="#666" stroke-dasharray="4 6" stroke-width="1"/>`
      : "");

  return `<svg viewBox="0 0 ${svgW} ${svgH}" width="${Math.min(svgW, 1100)}">
      <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5"
        markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#888"/>
      </marker></defs>
      ${guides}${edges}${boxes}
    </svg>`;
}

const SHARED_CSS = `
    body { font-family: -apple-system, "PingFang TC", "Microsoft JhengHei", sans-serif;
           padding: 16px 20px; background: var(--bg,#1e1e1e); color: var(--fg,#ddd);
           --bg-card:#2a2a2a; }
    @media (prefers-color-scheme: light) {
      body { --bg:#fff; --fg:#333; --bg-card:#f5f5f5; background: var(--bg); color: var(--fg); }
    }
    h1 { font-size: 1.15em; } h2 { font-size: 1em; margin: 24px 0 4px; }
    .legend, .empty { font-size: .85em; opacity: .8; }
    .fn { font: 600 12px Menlo, Consolas, monospace; fill: var(--fg,#ddd); }
    .meta { font-size: 10px; } .guide { font-size: 11px; }
    .file { border-top: 1px solid #555; padding-top: 8px; }
    .stat { font-size: .82em; opacity: .85; margin: 2px 0 8px; }
    svg { max-width: 100%; height: auto; display: block; }`;

const LEGEND = `<p class="legend">💥 動作　🧮 計算　<span style="color:#d29922">╌╌▸ 橘色虛線 = 箭頭跨層過遠</span>　×N = 被 N 處呼叫</p>`;

/** 整個專案的報告：每個檔案一張圖 + 統計 */
export function renderProjectHtml(files: FileGraph[]): string {
  const totalA = files.reduce((s, f) => s + f.nodes.filter(n => n.category === "action").length, 0);
  const totalC = files.reduce((s, f) => s + f.nodes.filter(n => n.category === "calculation").length, 0);
  const sections = files.map(f => {
    const a = f.nodes.filter(n => n.category === "action").length;
    const c = f.nodes.filter(n => n.category === "calculation").length;
    return `<section class="file">
      <h2>📄 ${escapeHtml(f.fileName)}</h2>
      <p class="stat">💥 動作 ${a} 個｜🧮 計算 ${c} 個</p>
      ${renderLayerSvg(f.nodes)}</section>`;
  }).join("");
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="UTF-8">
    <style>${SHARED_CSS}</style></head><body>
    <h1>FP Mentor 專案分層報告（${files.length} 個檔案）</h1>
    <p class="stat">全專案：💥 動作 ${totalA} 個｜🧮 計算 ${totalC} 個
      ${totalC + totalA > 0 ? `｜計算佔比 ${Math.round(totalC / (totalA + totalC) * 100)}%（越高越好測試）` : ""}</p>
    ${LEGEND}${sections}</body></html>`;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
