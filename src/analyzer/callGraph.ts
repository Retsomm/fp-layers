// ============================================================
// 【計算層 - 中層】callGraph.ts
// 職責：把函式排成「層」— 對應書中第 8 章的呼叫圖（call graph）
// 規則：層級 = 到最底層函式的最長路徑
//   - 不呼叫任何本檔函式的 → 第 0 層（最底層、最可重用）
//   - 越上層的函式離底層越遠、越貼近業務
// 書中的判讀技巧：
//   - 箭頭長短不一（跨很多層呼叫）→ 實作可能「不夠直觀」
//   - 底層函式被越多箭頭指到 → 越值得投資測試（改動風險高）
// ============================================================
import { Verdict } from "./classify";

export interface GraphNode {
  name: string;
  category: "action" | "calculation";
  layer: number;
  /** 只保留呼叫「本檔案內函式」的邊 */
  callsLocal: string[];
  /** 被幾個函式呼叫（呼叫圖中越下層通常越多）*/
  calledByCount: number;
  /** 箭頭跨越的層數差（差距大＝實作可能混了不同抽象層級）*/
  maxArrowSpan: number;
}

export function buildLayeredGraph(verdicts: Verdict[]): GraphNode[] {
  const names = new Set(verdicts.map(v => v.facts.name));
  const localCalls = new Map<string, string[]>();
  for (const v of verdicts) {
    localCalls.set(v.facts.name, [...new Set(v.facts.calls.filter(c => names.has(c) && c !== v.facts.name))]);
  }

  // 遞迴（含記憶化）計算層級 = 1 + 被呼叫函式的最大層級
  const memo = new Map<string, number>();
  const layerOf = (name: string, visiting = new Set<string>()): number => {
    if (memo.has(name)) return memo.get(name)!;
    if (visiting.has(name)) return 0; // 循環呼叫時保守處理
    visiting.add(name);
    const callees = localCalls.get(name) ?? [];
    const layer = callees.length === 0 ? 0 : 1 + Math.max(...callees.map(c => layerOf(c, visiting)));
    visiting.delete(name);
    memo.set(name, layer);
    return layer;
  };

  const calledBy = new Map<string, number>();
  for (const callees of localCalls.values()) {
    for (const c of callees) calledBy.set(c, (calledBy.get(c) ?? 0) + 1);
  }

  return verdicts.map(v => {
    const name = v.facts.name;
    const layer = layerOf(name);
    const callees = localCalls.get(name) ?? [];
    const spans = callees.map(c => layer - layerOf(c));
    return {
      name,
      category: v.category,
      layer,
      callsLocal: callees,
      calledByCount: calledBy.get(name) ?? 0,
      maxArrowSpan: spans.length ? Math.max(...spans) : 0,
    };
  });
}
