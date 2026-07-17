// ============================================================
// 【計算層 - 中層】classify.ts
// 職責：根據函式事實，判斷每個函式是 Action 還是 Calculation
// 對應書中第 3 章：「動作、計算、資料的區分」
// 重點觀念：Action 具有傳染性 —— 只要呼叫了一個 Action，
//           你自己也變成 Action！
// ============================================================
import { FunctionFacts } from "./parse";

export type Category = "action" | "calculation";

export interface Verdict {
  facts: FunctionFacts;
  category: Category;
  /** 判定為 Action 的原因清單（給使用者看的教學說明） */
  reasons: string[];
  /** 可以改善的建議（對應書中的重構技巧） */
  suggestions: string[];
}

/** 已知的「不純」全域 API：呼叫它們就是 Action */
const IMPURE_CALLS: Array<{ pattern: RegExp; why: string; tip?: string }> = [
  { pattern: /^console\./, why: "呼叫 console.*（輸出到外部世界）" },
  { pattern: /^(fetch|axios)/, why: "發送網路請求（與外部世界互動）", tip: "可將「組請求資料」抽成計算，只留下送出的動作" },
  { pattern: /localStorage|sessionStorage/, why: "讀寫瀏覽器儲存空間（共享可變狀態）" },
  { pattern: /^document\.|^window\./, why: "存取 DOM / window（讀寫外部狀態）" },
  { pattern: /^Math\.random/, why: "Math.random() 每次呼叫結果都不同（隱藏的輸入！）", tip: "把亂數當「參數」傳進來，函式就變回計算了" },
  { pattern: /^Date\.now|^new Date/, why: "取得目前時間（依賴「何時執行」）", tip: "把時間當「參數」傳進來（隱性輸入 → 顯性參數）" },
  { pattern: /^(setTimeout|setInterval|requestAnimationFrame)/, why: "排程未來執行（依賴時間）" },
  { pattern: /^(alert|confirm|prompt)/, why: "跳出對話框（與使用者互動）" },
  { pattern: /^JSON\.parse$/, why: "", tip: "" }, // JSON.parse 是計算，列出避免誤判前綴
];

/**
 * 分類所有函式。純函式：事實進、判決出。
 * 需要兩階段：先看「自身行為」，再迭代傳播「呼叫到 Action 就變 Action」。
 */
export function classifyAll(all: FunctionFacts[]): Verdict[] {
  const byName = new Map(all.map(f => [f.name, f]));

  // 第一階段：只看自身行為
  const verdicts = new Map<string, Verdict>(
    all.map(f => [f.name, classifyOwnBehavior(f)])
  );

  // 第二階段：傳染！反覆掃描直到沒有變化（不動點迭代）
  let changed = true;
  while (changed) {
    changed = false;
    for (const v of verdicts.values()) {
      if (v.category === "action") continue;
      for (const callee of v.facts.calls) {
        const calleeVerdict = verdicts.get(callee);
        if (calleeVerdict?.category === "action") {
          v.category = "action";
          v.reasons.push(`呼叫了 Action「${callee}」（動作會傳染！）`);
          v.suggestions.push(`考慮把呼叫「${callee}」的部分往外移，讓本函式只做決策（計算）`);
          changed = true;
          break;
        }
      }
    }
  }
  return [...verdicts.values()];
}

/** 只根據函式自身的行為判斷（不含傳染） */
function classifyOwnBehavior(f: FunctionFacts): Verdict {
  const reasons: string[] = [];
  const suggestions: string[] = [];

  for (const call of f.calls) {
    for (const rule of IMPURE_CALLS) {
      if (rule.why && rule.pattern.test(call)) {
        reasons.push(rule.why);
        if (rule.tip) suggestions.push(rule.tip);
      }
    }
  }
  if (f.assignsOuterScope) {
    reasons.push("修改了函式外部的變數（寫入共享狀態）");
    suggestions.push("改成「回傳新值」，由呼叫端決定怎麼用（copy-on-write 思維）");
  }
  if (f.mutatesData) {
    reasons.push("直接修改了物件/陣列（例如 push、屬性賦值）");
    suggestions.push("改用展開運算子或 map/filter 產生「副本」，保持資料不可變");
  }
  if (f.isAsync && reasons.length === 0) {
    reasons.push("async 函式通常涉及 I/O（時間相依）");
  }

  return {
    facts: f,
    category: reasons.length > 0 ? "action" : "calculation",
    reasons: dedupe(reasons),
    suggestions: dedupe(suggestions),
  };
}

const dedupe = (xs: string[]) => [...new Set(xs)];
