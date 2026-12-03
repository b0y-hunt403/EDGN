const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveSignatureProvider,
  SandboxSignatureProvider,
  ManualSignatureProvider,
  UnavailableSignatureProvider,
} = require("../dist/signatures/signature-provider");

function assertHttpError(fn, status, code) {
  assert.throws(fn, (error) => {
    const response = typeof error.getResponse === "function" ? error.getResponse() : null;
    return error.getStatus?.() === status && response?.code === code;
  });
}

test("sandbox signature provider is deterministic and explicitly non-production", async () => {
  const provider = resolveSignatureProvider("SANDBOX", "test-key");
  assert.ok(provider instanceof SandboxSignatureProvider);
  assert.equal(provider.isProduction, false);
  const input = {
    reference: "SIG-2026-000001",
    documentHash: "a".repeat(64),
    purpose: "GUARANTEE_ISSUANCE",
  };
  const first = await provider.sign(input);
  const second = await provider.sign(input);
  assert.equal(first.signatureValue, second.signatureValue);
  assert.equal(first.signatureFormat, "SANDBOX_HMAC_SHA256");
  assert.equal(first.isProduction, false);
  assert.match(first.note, /SANDBOX/);
  assert.notEqual(
    (await provider.sign({ ...input, documentHash: "b".repeat(64) })).signatureValue,
    first.signatureValue,
  );
});

test("manual provider never invents a signature", async () => {
  const provider = resolveSignatureProvider("MANUAL");
  assert.ok(provider instanceof ManualSignatureProvider);
  await assert.rejects(
    () =>
      provider.sign({
        reference: "SIG-1",
        documentHash: "a".repeat(64),
        purpose: "GUARANTEE_ISSUANCE",
      }),
    (error) => {
      const response = error.getResponse?.();
      return response?.code === "MANUAL_SIGNATURE_EVIDENCE_REQUIRED";
    },
  );
});

test("production provider fails closed when no INSA/CA/HSM integration is configured", async () => {
  const provider = resolveSignatureProvider("PRODUCTION");
  assert.ok(provider instanceof UnavailableSignatureProvider);
  assert.equal(provider.isProduction, true);
  await assert.rejects(
    () =>
      provider.sign({
        reference: "SIG-1",
        documentHash: "a".repeat(64),
        purpose: "GUARANTEE_ISSUANCE",
      }),
    (error) => {
      const response = error.getResponse?.();
      return response?.code === "SIGNATURE_PROVIDER_NOT_CONFIGURED";
    },
  );
});

test("unknown signature mode defaults to manual rather than production", () => {
  assert.equal(resolveSignatureProvider("garbage").mode, "MANUAL");
  assert.equal(resolveSignatureProvider(null).mode, "MANUAL");
});
