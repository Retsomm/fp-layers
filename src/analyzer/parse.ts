// ============================================================
// 【計算層 - 最底層】parse.ts
// 職責：把「原始碼字串」解析成「函式資訊資料」
// 這一層是純計算：同樣的程式碼進來，永遠得到同樣的結果。
// 上層完全不需要知道我們用 TypeScript Compiler API 解析
// （這就是書中第 9 章的「抽象屏障 Abstraction Barrier」）
// ============================================================
import * as ts from "typescript";

/** 一個函式的原始事實（資料 Data：不可變的紀錄） */
export interface FunctionFacts {
  name: string;
  /** 函式名稱在檔案中的起訖位置（字元 offset） */
  nameStart: number;
  nameEnd: number;
  bodyStart: number;
  bodyEnd: number;
  /** 函式內呼叫了哪些識別字，例如 ["console.log", "fetch", "sum"] */
  calls: string[];
  /** 是否對「外部變數」賦值（修改了自己範圍外的東西） */
  assignsOuterScope: boolean;
  /** 是否對參數/外部物件做屬性賦值或呼叫變異方法（push、splice…） */
  mutatesData: boolean;
  /** 是否使用 async / await（通常代表 I/O） */
  isAsync: boolean;
}

/** 會變異陣列/物件的內建方法（呼叫它們＝修改資料） */
const MUTATING_METHODS = new Set([
  "push", "pop", "shift", "unshift", "splice", "sort", "reverse",
  "fill", "copyWithin", "set", "delete", "add", "clear",
]);

/** 從原始碼取出所有具名函式的事實。純函式：字串進、資料出。 */
export function parseFunctions(sourceText: string): FunctionFacts[] {
  const sf = ts.createSourceFile("file.ts", sourceText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const results: FunctionFacts[] = [];

  const visit = (node: ts.Node) => {
    const fn = asNamedFunction(node);
    if (fn) results.push(collectFacts(fn.name, fn.node, sf));
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return results;
}

/** 判斷節點是不是「有名字的函式」：function 宣告、const foo = () => {}、方法 */
function asNamedFunction(node: ts.Node): { name: ts.Node; node: ts.FunctionLikeDeclaration } | null {
  if (ts.isFunctionDeclaration(node) && node.name && node.body) {
    return { name: node.name, node };
  }
  if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.name) &&
      (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
    return { name: node.name, node: node.initializer };
  }
  if (ts.isMethodDeclaration(node) && node.body && ts.isIdentifier(node.name)) {
    return { name: node.name, node };
  }
  return null;
}

/** 走訪一個函式本體，收集所有事實 */
function collectFacts(nameNode: ts.Node, fn: ts.FunctionLikeDeclaration, sf: ts.SourceFile): FunctionFacts {
  const calls: string[] = [];
  let assignsOuterScope = false;
  let mutatesData = false;

  // 收集這個函式自己宣告的區域變數與參數名（用來判斷什麼是「外部」）
  const locals = new Set<string>();
  fn.parameters.forEach(p => ts.isIdentifier(p.name) && locals.add(p.name.text));

  const walk = (node: ts.Node) => {
    // 內層函式不深入（各自獨立分析）
    if (node !== fn && asNamedFunction(node)) return;

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      locals.add(node.name.text);
    }
    if (ts.isCallExpression(node)) {
      const calleeText = node.expression.getText(sf);
      calls.push(calleeText);
      // arr.push(...) 這種變異方法呼叫
      if (ts.isPropertyAccessExpression(node.expression) &&
          MUTATING_METHODS.has(node.expression.name.text)) {
        mutatesData = true;
      }
    }
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = node.left;
      if (ts.isIdentifier(left) && !locals.has(left.text)) {
        assignsOuterScope = true;          // 例如 total = 0（total 是外部變數）
      }
      if (ts.isPropertyAccessExpression(left) || ts.isElementAccessExpression(left)) {
        mutatesData = true;                // 例如 cart.total = 10 或 arr[0] = 1
      }
    }
    // ++ 與 -- 也算賦值
    if ((ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
        (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)) {
      if (ts.isIdentifier(node.operand) && !locals.has(node.operand.text)) assignsOuterScope = true;
    }
    ts.forEachChild(node, walk);
  };
  if (fn.body) walk(fn.body);

  const isAsync = !!fn.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword);

  return {
    name: nameNode.getText(sf),
    nameStart: nameNode.getStart(sf),
    nameEnd: nameNode.getEnd(),
    bodyStart: fn.getStart(sf),
    bodyEnd: fn.getEnd(),
    calls,
    assignsOuterScope,
    mutatesData,
    isAsync,
  };
}
