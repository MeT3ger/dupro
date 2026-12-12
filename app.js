import "@fontsource-variable/manrope";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/cyrillic-400.css";
import {
  createIcons,
  UserPlus,
  Maximize2,
  Play,
  SquareTerminal,
  Trash2,
  ChevronDown,
  BookOpen,
  Layers,
  Pencil,
  Copy,
  Plus,
  X,
} from "lucide";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { yCollab, yUndoManagerKeymap } from "y-codemirror.next";
import { EditorView, keymap } from "@codemirror/view";
import { basicSetup } from "codemirror";
import { indentWithTab } from "@codemirror/commands";
import { python } from "@codemirror/lang-python";
import {
  HighlightStyle,
  syntaxHighlighting,
  indentUnit,
} from "@codemirror/language";
import { tags } from "@lezer/highlight";

const $ = (id) => document.getElementById(id);
const random = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
const fresh = !/^#[a-f0-9]{32}$/.test(location.hash);
if (fresh) history.replaceState(null, "", "#" + random());
const room = location.hash.slice(1);
window.onhashchange = () => location.reload();
$("room").textContent = "#" + room.slice(0, 6).toUpperCase();
createIcons({
  icons: {
    UserPlus,
    Maximize2,
    Play,
    SquareTerminal,
    Trash2,
    ChevronDown,
    BookOpen,
    Layers,
    Pencil,
    Copy,
    Plus,
    X,
  },
});
const doc = new Y.Doc();
const code = doc.getText("code");
const shared = doc.getMap("shared");
const provider = new WebsocketProvider(
  location.origin.replace(/^http/, "ws") + "/room",
  room,
  doc,
  { disableBc: true },
);
const people = provider.awareness;
const task = () => shared.get("task");
let editor;
const palette = ["#b9ef87", "#c1a6ff", "#82d6ff", "#ffb686"];
function setName(name, color) {
  people.setLocalStateField("user", { name, color });
}
function showPeople() {
  $("people").replaceChildren();
  for (const [id, { user }] of people.getStates()) {
    if (!user?.name) continue;
    const self = id === doc.clientID;
    const avatar = document.createElement("button");
    avatar.textContent = self ? "Я" : user.name[0].toUpperCase();
    avatar.style.backgroundColor = user.color;
    avatar.title = user.name + (self ? " · Вы, изменить имя" : "");
    avatar.onclick = () => (self ? rename() : notify(user.name));
    $("people").append(avatar);
  }
}
people.on("change", showPeople);
function connection(online) {
  $("status").classList.toggle("online", online);
  $("status").textContent = online ? "В сети" : "Переподключение…";
  $("run").disabled = !online;
}
provider.on("status", ({ status }) => {
  if (status !== "connected") connection(false);
});
provider.on("sync", (online) => {
  connection(online);
  if (!online || editor) return;
  const others = [...people.getStates().values()].filter((p) => p.user);
  const color =
    palette.find((c) => !others.some((p) => p.user.color === c)) || palette[1];
  if (fresh) sessionStorage.setItem(room, "Учитель");
  setName(
    localStorage.duproName || sessionStorage.getItem(room) || "Ученик",
    color,
  );
  editor = new EditorView({
    parent: $("editor"),
    doc: code.toString(),
    extensions: [
      keymap.of([...yUndoManagerKeymap, indentWithTab]),
      basicSetup,
      python(),
      indentUnit.of("    "),
      EditorView.theme({}, { dark: true }),
      syntaxHighlighting(
        HighlightStyle.define([
          { tag: tags.comment, color: "#838d99" },
          { tag: [tags.keyword, tags.operator], color: "#cd9bfa" },
          {
            tag: [
              tags.function(tags.variableName),
              tags.standard(tags.variableName),
            ],
            color: "#82ccff",
          },
          { tag: tags.string, color: "#b9e984" },
          { tag: tags.number, color: "#ffb887" },
          { tag: tags.paren, color: "#f2ce80" },
        ]),
      ),
      yCollab(code, people),
      EditorView.updateListener.of(({ state }) => {
        const pos = state.selection.main.head,
          line = state.doc.lineAt(pos);
        $("position").textContent =
          "Стр " + line.number + ", Стлб " + (pos - line.from + 1);
      }),
    ],
  });
  render();
});
function render() {
  const t = task();
  if (!t) return;
  for (const key of ["title", "description", "input", "expected"])
    $(key).textContent = t[key];
  const r = shared.get("result");
  const valid = r && r.code === code.toString() && r.task === JSON.stringify(t);
  $("badge").textContent = valid ? r.status : "";
  $("badge").className = valid ? r.style : "";
  $("output").textContent = valid
    ? r.text
    : "Запустите код, чтобы увидеть результат";
  $("output").className = valid ? (r.style === "bad" ? "bad" : "") : "dim";
  if (valid) document.querySelector("section").classList.remove("fold");
}
shared.observe(render);
code.observe(render);
$("clear").onclick = () => shared.delete("result");
$("collapse").onclick = () =>
  document.querySelector("section").classList.toggle("fold");
$("expand").onclick = () =>
  document.querySelector("main").classList.toggle("wide");

let active;
function stop() {
  if (!active) return;
  clearTimeout(active.timer);
  active.worker.terminate();
  active = null;
}
function run() {
  if (!provider.synced) return;
  stop();
  const t = task();
  const snapshot = {
    id: random(),
    code: code.toString(),
    task: JSON.stringify(t),
  };
  function publish(status, text, style = "dim") {
    shared.set("result", { ...snapshot, status, text, style });
  }
  publish("Запуск", "Загрузка Python…");
  const worker = new Worker("/runner.js", { type: "module" });
  function finish(status, text, style = "bad") {
    if (active?.worker !== worker) return;
    stop();
    if (shared.get("result")?.id === snapshot.id) publish(status, text, style);
  }
  const timeout = () => finish("Ошибка", "Превышено время выполнения (5 с)");
  active = {
    worker,
    timer: setTimeout(
      () => finish("Ошибка", "Python не загрузился за 60 секунд"),
      60000,
    ),
  };
  worker.onerror = (e) =>
    finish("Ошибка", e.message || "Не удалось запустить Python");
  worker.onmessage = ({ data }) => {
    if (active?.worker !== worker) return;
    if (data === "ready") {
      clearTimeout(active.timer);
      active.timer = setTimeout(timeout, 5000);
      worker.postMessage({ code: snapshot.code, input: t.input });
      return;
    }
    const { output, error } = data;
    if (error) finish("Ошибка", output + error);
    else if (output.trimEnd() === t.expected.trimEnd())
      finish("✓ OK", output || "(пустой вывод)", "good");
    else
      finish(
        "Неверный ответ",
        "Получено: " +
          (output || "(пусто)") +
          "\nОжидалось: " +
          (t.expected || "(пусто)"),
      );
  };
}
$("run").onclick = run;
window.onkeydown = (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !dialog.open) {
    e.preventDefault();
    run();
  }
};
const dialog = document.querySelector("dialog"),
  form = document.querySelector("form");
function modal(title, html, submit) {
  dialog.querySelector("h2").textContent = title;
  form.innerHTML = html;
  form.onsubmit = (e) => {
    e.preventDefault();
    submit?.(new FormData(form));
  };
  if (!dialog.open) dialog.showModal();
}
$("close").onclick = () => dialog.close();
let timer;
function notify(text) {
  $("toast").textContent = text;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 2400);
}
async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    notify("Скопировано");
  } catch {
    window.prompt("Скопируйте текст", text);
  }
}
document
  .querySelectorAll("[data-copy]")
  .forEach((b) => (b.onclick = () => copy($(b.dataset.copy).textContent)));
$("invite").onclick = () => {
  const local = ["localhost", "127.0.0.1"].includes(location.hostname);
  modal(
    "Пригласить в комнату",
    "<p>По ссылке можно редактировать код и задачу, запускать Python и видеть общий результат.</p>" +
      (local
        ? "<p>Локальная ссылка работает только на этом компьютере.</p>"
        : "") +
      '<input aria-label="Ссылка на комнату" readonly><button class="primary">Скопировать ссылку</button>',
    () => {
      dialog.close();
      copy(location.href);
    },
  );
  form.querySelector("input").value = location.href;
};
function rename() {
  modal(
    "Ваше имя",
    '<input name="name" required maxlength="20"><button class="primary">Сохранить</button>',
    (data) => {
      const name = data.get("name").trim();
      if (!name) return;
      localStorage.duproName = name;
      setName(name, people.getLocalState().user.color);
      dialog.close();
    },
  );
  form.elements.name.value = people.getLocalState().user.name;
}
function apply(t, replace) {
  if (
    replace &&
    code.length &&
    !confirm("Заменить текущий код у всех участников комнаты?")
  )
    return;
  doc.transact(() => {
    shared.set("task", t);
    shared.delete("result");
    if (replace) {
      code.delete(0, code.length);
      code.insert(0, t.code);
    }
  });
  dialog.close();
}
$("templates").onclick = async () => {
  const list = await fetch("/tasks.json").then((r) => r.json());
  modal("Шаблоны задач", "");
  for (const t of list) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t.title;
    button.onclick = () => apply(t, true);
    form.append(button);
  }
};
function compose(edit) {
  if (!task()) return;
  modal(
    edit ? "Изменить задачу" : "Создать задачу",
    '<label>Название<input name="title" maxlength="80" required></label>' +
      '<label>Условие<textarea name="description" maxlength="4000" rows="3"></textarea></label>' +
      '<label>Входные данные<textarea name="input" maxlength="8000"></textarea></label>' +
      '<label>Ожидаемый вывод<textarea name="expected" maxlength="8000"></textarea></label>' +
      (edit
        ? "<p>Код в редакторе сохранится.</p>"
        : '<label>Начальный код<textarea name="code" maxlength="16000" rows="3"></textarea></label>') +
      '<button class="primary">Применить для всех</button>',
    (data) => {
      const t = Object.fromEntries(data);
      t.code ??= task().code;
      apply(t, !edit);
    },
  );
  if (edit)
    for (const key of ["title", "description", "input", "expected"])
      form.elements[key].value = task()[key];
}
$("edit").onclick = () => compose(true);
$("create").onclick = () => compose(false);
