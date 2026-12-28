const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("typescript");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../src/api/client.ts"), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
function setup(fetch) {
  const ctx = {
    exports: {},
    require: () => ({ API_URL: "https://test.invalid" }),
    fetch,
    FormData,
    AbortController,
    setTimeout,
    clearTimeout,
  };
  vm.runInNewContext(code, ctx);
  return ctx.exports;
}
async function main() {
  let n = 0;
  async function check(name, fn) {
    await fn();
    console.log("PASS " + name);
    n++;
  }
  await check("bearer JSON request", async () => {
    const c = setup(async (url, o) => {
      assert.equal(url, "https://test.invalid/api/test");
      assert.equal(o.headers.Authorization, "Bearer token");
      assert.equal(o.headers["x-addisvenue-client"], "mobile");
      assert.equal(o.credentials, "omit");
      assert.equal(o.body, '{"name":"Venue"}');
      return new Response('{"ok":true}');
    });
    c.setAuthToken("token");
    assert.equal((await c.api("/api/test", { method: "POST", body: { name: "Venue" } })).ok, true);
  });
  await check("authenticated multipart preserves the file and browser boundary", async () => {
    const data = new FormData();
    data.append("file", new Blob(["sample"]), "sample.jpg");
    const c = setup(async (url, o) => {
      assert.equal(o.body, data);
      assert.equal(o.headers.Authorization, "Bearer session");
      assert.equal(o.headers["Content-Type"], undefined);
      return new Response('{"url":"ok"}');
    });
    c.setAuthToken("session");
    assert.equal((await c.api("/api/uploads/receipt", { method: "POST", body: data })).url, "ok");
  });
  await check("receipt viewer rejects external URLs before sending a token", async () => {
    let calls = 0;
    const c = setup(async () => {
      calls++;
    });
    c.setAuthToken("session");
    await assert.rejects(c.receiptBytes("https://test.invalid/receipt"));
    assert.equal(calls, 0);
  });
  await check("receipt preview uses the protected route", async () => {
    const c = setup(async (url, o) => {
      assert.equal(o.headers.Authorization, "Bearer session");
      return new Response("pdf", { headers: { "Content-Type": "application/pdf" } });
    });
    c.setAuthToken("session");
    assert.equal((await c.receiptBytes("/api/uploads/receipt/file?key=example")).extension, "pdf");
  });
  await check("malformed success rejected", async () => {
    const c = setup(async () => new Response("<html>wrong server</html>"));
    await assert.rejects(c.api("/api/test"), (e) => e.status === 502);
  });
  await check("body read failure is network error", async () => {
    const c = setup(async () => ({
      text: async () => {
        throw new Error("Disconnected");
      },
    }));
    await assert.rejects(c.api("/api/test"), (e) => e.isNetwork);
  });
  await check("current expired session signs out", async () => {
    let expired = 0;
    const c = setup(async () => new Response("{}", { status: 401 }));
    c.setAuthToken("current");
    c.setSessionExpiredHandler(() => expired++);
    await assert.rejects(c.api("/api/test"), (e) => e.status === 401);
    assert.equal(expired, 1);
  });
  await check("stale request cannot sign out new session", async () => {
    let complete,
      expired = 0;
    const c = setup(
      () =>
        new Promise((r) => {
          complete = r;
        }),
    );
    c.setAuthToken("old");
    c.setSessionExpiredHandler(() => expired++);
    const pending = c.api("/api/test");
    c.setAuthToken("new");
    complete(new Response("{}", { status: 401 }));
    await assert.rejects(pending, (e) => e.status === 401);
    assert.equal(expired, 0);
  });
  await check("backend validation preserved", async () => {
    const c = setup(async () => new Response('{"error":"Account number is required"}', { status: 400 }));
    await assert.rejects(
      c.api("/api/test"),
      (e) => e.status === 400 && e.message === "Account number is required",
    );
  });
  console.log(n + " checks passed");
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
