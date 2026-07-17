// ============================================================
// 【計算層】annotate.ts
// 職責：把「原始碼 + 判決」轉成「加了註記的新原始碼字串」
// 純計算：不讀檔、不寫檔（那些是 CLI / extension 動作層的事）
// ============================================================
import { Verdict } from "./classify";

/** 在每個函式上方插入教學註記，回傳新字串（原始碼不動） */
export function annotateSource(sourceText: string, verdicts: Verdict[]): string {
  // 從檔案「尾端」往前插入，避免位移影響前面的 offset
  const sorted = [...verdicts].sort((a, b) => b.facts.bodyStart - a.facts.bodyStart);
  let out = sourceText;

  for (const v of sorted) {
    const start = v.facts.bodyStart;
    const indent = indentAt(out, start);
    const block = buildComment(v, indent);
    out = out.slice(0, start) + block + out.slice(start);
  }

  const header =
    `// ╔══════════════════════════════════════════════════════════╗\n` +
    `// ║  FP Mentor 分析結果（此檔為自動產生的副本，原檔未修改）  ║\n` +
    `// ║  💥 Action = 依賴時機/次數   🧮 Calculation = 純函式      ║\n` +
    `// ╚══════════════════════════════════════════════════════════╝\n\n`;
  return header + out;
}

function buildComment(v: Verdict, indent: string): string {
  const lines: string[] = [];
  if (v.category === "calculation") {
    lines.push(`// 🧮 Calculation ─ 純函式：好測試、可安心重用`);
  } else {
    lines.push(`// 💥 Action ─ 此函式依賴「何時執行」或「執行幾次」`);
    v.reasons.forEach(r => lines.push(`//    原因：${r}`));
    v.suggestions.forEach(s => lines.push(`//    💡 建議：${s}`));
  }
  return lines.map(l => l).join(`\n${indent}`) + `\n${indent}`;
}

/** 取得該 offset 所在行的縮排（讓註記對齊函式） */
function indentAt(text: string, offset: number): string {
  const lineStart = text.lastIndexOf("\n", offset - 1) + 1;
  const m = text.slice(lineStart, offset).match(/^[ \t]*/);
  return m ? m[0] : "";
}
