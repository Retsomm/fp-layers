#!/usr/bin/env node
// ============================================================
// 【動作層】cli.ts — 終端機進入點
// 用法：fp-mentor [目錄]（預設當前目錄）
// 流程：掃描檔案(動作) → 分析(計算) → 寫 .fp 副本與報告(動作)
// 注意這一層多薄：所有邏輯都在下層的純計算，CLI 只做 I/O。
// ============================================================
import * as fs from "fs";
import * as path from "path";
import { parseFunctions } from "./analyzer/parse";
import { classifyAll } from "./analyzer/classify";
import { buildLayeredGraph } from "./analyzer/callGraph";
import { annotateSource } from "./analyzer/annotate";
import { renderProjectHtml, FileGraph } from "./ui/layerView";

const EXT = new Set([".js", ".ts", ".jsx", ".tsx"]);
const SKIP_DIRS = new Set(["node_modules", "out", "dist", "build", ".git", ".vscode", "coverage"]);

function collectFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collectFiles(full, acc);
    } else if (EXT.has(path.extname(entry.name)) && !/\.fp\.[jt]sx?$/.test(entry.name)) {
      acc.push(full);
    }
  }
  return acc;
}

function main() {
  const root = path.resolve(process.argv[2] ?? ".");
  console.log(`\n🔍 FP Mentor 掃描：${root}\n`);

  const files = collectFiles(root);
  if (files.length === 0) {
    console.log("找不到 .js/.ts 檔案。");
    return;
  }

  const graphs: FileGraph[] = [];
  let totalA = 0, totalC = 0;

  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    const verdicts = classifyAll(parseFunctions(src));   // 純計算
    if (verdicts.length === 0) continue;

    // 寫出 .fp 副本（原檔完全不動）
    const ext = path.extname(file);
    const fpPath = file.slice(0, -ext.length) + ".fp" + ext;
    fs.writeFileSync(fpPath, annotateSource(src, verdicts)); // 純計算產字串 → 動作寫檔

    const nodes = buildLayeredGraph(verdicts);           // 純計算
    const rel = path.relative(root, file);
    graphs.push({ fileName: rel, nodes });

    const a = verdicts.filter(v => v.category === "action").length;
    const c = verdicts.filter(v => v.category === "calculation").length;
    totalA += a; totalC += c;

    // vitest 風格的逐檔輸出
    const bar = "💥".repeat(a) + "🧮".repeat(c);
    console.log(`  ${rel}`);
    console.log(`    ${bar}  （動作 ${a}｜計算 ${c}）→ 已產生 ${path.basename(fpPath)}`);
    for (const v of verdicts) {
      if (v.category === "action" && v.suggestions.length) {
        console.log(`    💡 ${v.facts.name}: ${v.suggestions[0]}`);
      }
    }
    console.log();
  }

  // 產生整體 HTML 報告
  const reportPath = path.join(root, "fp-report.html");
  fs.writeFileSync(reportPath, renderProjectHtml(graphs));

  const ratio = totalA + totalC > 0 ? Math.round(totalC / (totalA + totalC) * 100) : 0;
  console.log("─".repeat(50));
  console.log(`✅ 分析完成：${graphs.length} 個檔案｜💥 ${totalA} 動作｜🧮 ${totalC} 計算（計算佔比 ${ratio}%）`);
  console.log(`📊 分層報告：${reportPath}（用瀏覽器開啟）`);
  console.log(`📝 各檔案旁已產生 *.fp.* 註記副本，原始檔未修改\n`);
}

main();
