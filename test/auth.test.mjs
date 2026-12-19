import assert from "node:assert/strict";
import http from "node:http";
import { after, before, test } from "node:test";

const user = { id: "11111111-1111-4111-8111-111111111111", email: "a@b.se" };
const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const exp = Math.floor(Date.now() / 1000) + 3600;
const accessToken = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: user.id, exp })}.c2ln`;

// What the fake Supabase answers for each password.
const answers = {
  correct: [200, { access_token: accessToken, token_type: "bearer", expires_in: 3600, expires_at: exp, refresh_token: "r", user }],
  wrongpw: [400, { error_code: "invalid_credentials", msg: "supabase text" }],
  unconfirmed: [400, { error_code: "email_not_confirmed", msg: "supabase text" }],
  limited: [429, { error_code: "over_request_rate_limit", msg: "supabase text" }],
  serverdown: [500, { error_code: "unexpected_failure", msg: "supabase text" }],
  existing: [422, { error_code: "user_already_exists", msg: "supabase text" }],
};

const supabase = http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const [status, json] = answers[JSON.parse(body || "{}").password] ?? [404, {}];
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(json));
});

let app;

before(async () => {
  await new Promise((resolve) => supabase.listen(0, "127.0.0.1", resolve));
  Object.assign(process.env, {
    SUPABASE_URL: `http://127.0.0.1:${supabase.address().port}`,
    SUPABASE_KEY: "test",
    FRONTEND_URL: "https://frontend.example",
    VERCEL: "1", // production cookies, and no listening server
  });
  app = (await import("../src/index.ts")).default;
});

after(() => supabase.close());

const post = (path, password) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "a@b.se", password }),
  });

test("login sets a cookie other sites cannot use", async () => {
  const res = await post("/auth/login", "correct");
  assert.equal(res.status, 200);

  const cookies = res.headers.getSetCookie();
  assert.ok(cookies.length > 0);
  for (const cookie of cookies) {
    assert.match(cookie, /; HttpOnly/);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; SameSite=Lax/);
  }
  assert.ok(!(await res.text()).includes(accessToken));
});

for (const [path, password, status] of [
  ["/auth/login", "wrongpw", 401],
  ["/auth/login", "unconfirmed", 403],
  ["/auth/login", "limited", 429],
  ["/auth/login", "serverdown", 500],
  ["/auth/register", "existing", 400],
  ["/auth/register", "serverdown", 500],
]) {
  test(`${path} answers ${status} for "${password}" without Supabase text`, async () => {
    const res = await post(path, password);
    assert.equal(res.status, status);
    assert.doesNotMatch(await res.text(), /supabase text/);
  });
}

test("bookings need a logged-in user", async () => {
  assert.equal((await app.request("/bookings")).status, 401);
});
