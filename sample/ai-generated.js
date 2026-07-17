// 練習用檔案：這是「典型 AI 產生」的購物車程式碼，動作與計算全混在一起。
// 打開此檔並執行「FP Mentor: 分析目前檔案」看看標記結果，
// 再開「顯示呼叫圖分層檢視」觀察結構。

let cart = [];
let total = 0;

function addItem(name, price) {
  cart.push({ name, price, addedAt: Date.now() }); // 修改外部變數 + 隱藏的時間輸入
  calcTotal();
  updateDom();
}

function calcTotal() {
  total = 0;                       // 修改外部變數 → 其實這應該是計算！
  for (const item of cart) {
    total += item.price;
  }
  if (total >= 20) {
    total = total * 0.9;
  }
}

function updateDom() {
  document.querySelector("#total").textContent = total; // DOM = 動作
}

// ===== 對照組：重構後的樣子（計算已抽出）=====

function itemsTotal(items) {           // 🧮 純計算：好測、可重用
  return items.reduce((sum, i) => sum + i.price, 0);
}

function applyDiscount(amount) {       // 🧮 純計算：折扣「決策」
  return amount >= 20 ? amount * 0.9 : amount;
}

function addItemBetter(items, name, price, now) {  // 🧮 copy-on-write：回傳副本
  return [...items, { name, price, addedAt: now }];
}

function handleAddClick(name, price) { // 💥 動作層薄薄一層，只做「執行」
  cart = addItemBetter(cart, name, price, Date.now());
  const finalTotal = applyDiscount(itemsTotal(cart));
  document.querySelector("#total").textContent = finalTotal;
}
