import { loadPyodide } from "/python/pyodide.mjs";
const py = await loadPyodide({ indexURL: "/python/" });
self.onmessage = ({ data }) => {
  py.globals.set("_source", data.code);
  py.globals.set("_input", data.input);
  const result = py.runPython(`
import io, sys, traceback, contextlib, json
class Output(io.StringIO):
    def write(self, text):
        if self.tell() + len(text) > 16000:
            raise ValueError("Вывод превышает 16 000 символов")
        return super().write(text)

sys.stdin = io.StringIO(_input)
out = Output()
error = ""
with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
    try:
        exec(compile(_source, "main.py", "exec"), {"__name__": "__main__"})
    except BaseException as exc:
        if not isinstance(exc, SystemExit) or exc.code:
            error = "".join(traceback.format_exception(type(exc), exc, exc.__traceback__.tb_next))
json.dumps([out.getvalue(), error[:8000]])
`);
  const [output, error] = JSON.parse(result);
  postMessage({ output, error });
};
postMessage("ready");
