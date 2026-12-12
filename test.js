import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";

const server = spawn(process.execPath, ["server.js"], {
  env: { ...process.env, PORT: "0" },
  stdio: ["ignore", "pipe", "inherit"],
});
let browser;
try {
  const [line] = await once(server.stdout, "data");
  browser = await chromium.launch({ channel: "chrome" });
  const a = await browser.newPage();
  const b = await browser.newPage();
  for (const p of [a, b]) {
    p.setDefaultTimeout(10000);
    p.on("pageerror", console.error);
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text());
    });
  }
  await a.goto("http://127.0.0.1:" + String(line).trim().split(" ").pop());
  await a.waitForSelector(".cm-content");
  await b.goto(a.url());
  await a.waitForSelector("#people button:nth-child(2)");
  async function check(status, text) {
    await a.click("#run");
    await b.waitForFunction(
      () =>
        !["", "Запуск"].includes(document.querySelector("#badge").textContent),
    );
    const output = await b.textContent("#output");
    console.log(await b.textContent("#badge"), output.slice(0, 250));
    assert.equal(await b.textContent("#badge"), status);
    assert.ok(output.includes(text));
  }
  await check("✓ OK", "12");
  await b.click(".cm-content");
  await b.keyboard.press("End");
  await a.waitForSelector(".cm-ySelectionCaret", { state: "attached" });
  async function replace(value) {
    await b.click(".cm-content");
    await b.keyboard.press("ControlOrMeta+a");
    await b.keyboard.insertText(value);
    await a.waitForFunction(
      (v) => document.querySelector(".cm-line").textContent.startsWith(v),
      value,
    );
  }
  await replace("print(1)");
  await check("Неверный ответ", "12");
  await replace("print(1/0)");
  await check("Ошибка", "ZeroDivisionError");
  a.on("dialog", (d) => d.accept());
  await a.click("#create");
  for (const [field, value] of Object.entries({
    title: "Привет",
    input: "Мир",
    expected: "Мир",
    code: "print(input())",
  })) {
    await a.fill('[name="' + field + '"]', value);
  }
  await a.click("form button");
  await b.waitForSelector('h1:text("Привет")');
  await check("✓ OK", "Мир");
  await a.click("#templates");
  await a.click("form button:first-child");
  await b.waitForSelector('h1:text("Сумма двух чисел")');
  await check("✓ OK", "12");
  await replace("while True: pass");
  await check("Ошибка", "Превышено время");
} finally {
  await browser?.close();
  server.kill();
}
