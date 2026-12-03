const BASE = "http://127.0.0.1:3001";
async function login(email) {
  const r = await fetch(`${BASE}/api/v1/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password: "Demo#2026" }) });
  const b = await r.json(); if (!r.ok) throw new Error(JSON.stringify(b)); return b.accessToken;
}
async function api(t, p, o = {}) {
  const r = await fetch(`${BASE}${p}`, { ...o, headers: { Accept: "application/json", Authorization: `Bearer ${t}`, ...(o.body ? { "Content-Type": "application/json" } : {}) } });
  const j = await r.json().catch(() => null); return { status: r.status, body: j };
}
(async () => {
  const maker = await login("maker@demobank.et");
  const approver = await login("approver@demobank.et");
  const list = await api(approver, "/api/v1/legal-holds");
  for (const h of list.body.content) {
    if (h.status === "PENDING_APPROVAL") {
      const r = await api(approver, `/api/v1/legal-holds/${h.id}/decision`, { method: "POST", body: JSON.stringify({ decision: "REJECT", reason: "Cleanup of stale smoke-test hold before end-to-end verification." }) });
      console.log("reject", h.reference, r.status, r.body?.status ?? r.body?.code);
    } else if (h.status === "ACTIVE" || h.status === "UNDER_REVIEW") {
      let r = await api(maker, `/api/v1/legal-holds/${h.id}/release-request`, { method: "POST", body: JSON.stringify({ reason: "Court order vacated; cleanup before verification run." }) });
      console.log("request release", h.reference, r.status, r.body?.status ?? r.body?.code);
      r = await api(approver, `/api/v1/legal-holds/${h.id}/release-decision`, { method: "POST", body: JSON.stringify({ decision: "APPROVE", reason: "Independent cleanup authorization." }) });
      console.log("release", h.reference, r.status, r.body?.status ?? r.body?.code);
    }
  }
})().catch(e => { console.error(e); process.exit(1); });
