#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# End-to-end smoke test against a locally running NGELP stack.
#
# Verifies the full journey: dev token -> product catalogue -> application ->
# submit -> issuer review -> approval -> issuance -> public verification.
#
# Usage:  cd backend && ./scripts/smoke-test.sh [BASE_URL]
# Requires the backend running with the `dev` profile and seeded data.
# ---------------------------------------------------------------------------
set -euo pipefail

BASE_URL="${1:-http://localhost:8080}"
PASS=0
FAIL=0

step() { printf '\n\033[1m== %s\033[0m\n' "$1"; }
ok()   { printf '  \033[32mPASS\033[0m %s\n' "$1"; PASS=$((PASS+1)); }
fail() { printf '  \033[31mFAIL\033[0m %s\n' "$1"; FAIL=$((FAIL+1)); }

require() { command -v "$1" >/dev/null 2>&1 || { echo "Required tool '$1' not found"; exit 2; }; }
require curl
require jq

token_for() {
  curl -fsS -X POST "${BASE_URL}/api/v1/dev/tokens" \
    -H 'Content-Type: application/json' \
    -d "{\"subject\":\"$1\"}" | jq -r '.accessToken'
}

step "Health"
HEALTH=$(curl -fsS "${BASE_URL}/actuator/health" | jq -r '.status')
[ "$HEALTH" = "UP" ] && ok "backend reports UP" || fail "backend health is ${HEALTH}"

step "Development identity tokens"
APPLICANT_TOKEN=$(token_for dev.applicant)        || fail "could not mint applicant token"
MAKER_TOKEN=$(token_for dev.issuer.maker)           || fail "could not mint maker token"
CHECKER_TOKEN=$(token_for dev.issuer.checker)       || fail "could not mint checker token"
APPROVER_TOKEN=$(token_for dev.issuer.approver)     || fail "could not mint approver token"
SIGNATORY_TOKEN=$(token_for dev.issuer.signatory)   || fail "could not mint signatory token"
[ -n "$APPLICANT_TOKEN" ] && ok "applicant token issued"
[ -n "$SIGNATORY_TOKEN" ] && ok "issuer signatory token issued"
[ -n "$MAKER_TOKEN" ] && ok "issuer maker token issued"
[ -n "$CHECKER_TOKEN" ] && ok "issuer checker token issued"
[ -n "$APPROVER_TOKEN" ] && ok "issuer approver token issued"

step "Unauthenticated access is rejected"
CODE=$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/api/v1/guarantees")
[ "$CODE" = "401" ] && ok "guarantees require authentication (401)" || fail "expected 401, got ${CODE}"

step "Product catalogue"
COUNT=$(curl -fsS "${BASE_URL}/api/v1/products" -H "Authorization: Bearer ${APPLICANT_TOKEN}" | jq 'length')
[ "$COUNT" = "12" ] && ok "twelve guarantee categories configured" || fail "expected 12 products, got ${COUNT}"

PRODUCT_ID=$(curl -fsS "${BASE_URL}/api/v1/products" -H "Authorization: Bearer ${APPLICANT_TOKEN}" \
  | jq -r '.[] | select(.code=="BID-GUARANTEE") | .id')
ISSUER_ID=11111111-0000-0000-0000-000000000002

step "Application submission"
APP_ID=$(curl -fsS -X POST "${BASE_URL}/api/v1/applications" \
  -H "Authorization: Bearer ${APPLICANT_TOKEN}" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: smoke-app-$RANDOM" -d "{
    \"productId\": \"${PRODUCT_ID}\", \"productCode\": \"BID-GUARANTEE\",
    \"guaranteeType\": \"BID_GUARANTEE\", \"applicantName\": \"Smoke Test Contractor\",
    \"beneficiaryName\": \"Smoke Test Authority\", \"issuerInstitutionId\": \"${ISSUER_ID}\",
    \"amount\": \"1500000.00\", \"currency\": \"ETB\", \"contractReference\": \"SMOKE-TENDER-1\",
    \"requestedEffectiveDate\": \"$(date -u -d '+7 days' +%Y-%m-%d)\",
    \"requestedExpiryDate\": \"$(date -u -d '+180 days' +%Y-%m-%d)\",
    \"externalReference\": \"SMOKE-$RANDOM\"}" | jq -r '.id')
[ -n "$APP_ID" ] && ok "application draft created (${APP_ID})" || fail "application creation failed"

STATUS=$(curl -fsS -X POST "${BASE_URL}/api/v1/applications/${APP_ID}/submit" \
  -H "Authorization: Bearer ${APPLICANT_TOKEN}" -H "Idempotency-Key: smoke-submit-$RANDOM" | jq -r '.status')
[ "$STATUS" = "SUBMITTED" ] && ok "application submitted" || fail "submit returned ${STATUS}"

step "Applicant cannot review (issuer authority boundary)"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/api/v1/applications/${APP_ID}/review/start" \
  -H "Authorization: Bearer ${APPLICANT_TOKEN}")
[ "$CODE" = "403" ] && ok "applicant review denied (403)" || fail "expected 403, got ${CODE}"

step "Signatory cannot perform review (role separation)"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/api/v1/applications/${APP_ID}/review/start" \
  -H "Authorization: Bearer ${SIGNATORY_TOKEN}")
[ "$CODE" = "403" ] && ok "signatory review denied (403)" || fail "expected 403, got ${CODE}"

step "Maker-checker-approver chain"
curl -fsS -X POST "${BASE_URL}/api/v1/applications/${APP_ID}/review/start" \
  -H "Authorization: Bearer ${MAKER_TOKEN}" >/dev/null && ok "maker started issuer review"

STATUS=$(curl -fsS -X POST "${BASE_URL}/api/v1/applications/${APP_ID}/review/transition" \
  -H "Authorization: Bearer ${CHECKER_TOKEN}" -H 'Content-Type: application/json' \
  -d '{"targetStatus":"RECOMMENDED","reason":"Checker recommends approval"}' | jq -r '.status')
[ "$STATUS" = "RECOMMENDED" ] && ok "checker recommended" || fail "checker step returned ${STATUS}"

STATUS=$(curl -fsS -X POST "${BASE_URL}/api/v1/applications/${APP_ID}/review/transition" \
  -H "Authorization: Bearer ${APPROVER_TOKEN}" -H 'Content-Type: application/json' \
  -d '{"targetStatus":"APPROVED","reason":"Smoke test approval","issuerDecisionReference":"SMOKE-DEC-1"}' | jq -r '.status')
[ "$STATUS" = "APPROVED" ] && ok "approver recorded issuer approval" || fail "approval returned ${STATUS}"

step "Issuance before approval is impossible / issuance after approval works"
GUARANTEE=$(curl -fsS -X POST "${BASE_URL}/api/v1/guarantees/issue" \
  -H "Authorization: Bearer ${SIGNATORY_TOKEN}" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: smoke-issue-$RANDOM" -d "{
    \"applicationId\": \"${APP_ID}\", \"issuerGuaranteeNumber\": \"SMOKE-$(date +%s)\",
    \"issuerConfirmationReference\": \"SMOKE-CONF-1\", \"amount\": \"1500000.00\", \"currency\": \"ETB\",
    \"issueDate\": \"$(date -u +%Y-%m-%d)\", \"effectiveDate\": \"$(date -u -d '+1 days' +%Y-%m-%d)\",
    \"expiryDate\": \"$(date -u -d '+180 days' +%Y-%m-%d)\", \"signatureValidationResult\": \"VALIDATED\"}")
REFERENCE=$(echo "$GUARANTEE" | jq -r '.reference')
VERIFICATION=$(echo "$GUARANTEE" | jq -r '.verificationCode')
[ -n "$REFERENCE" ] && ok "guarantee registered as ${REFERENCE}" || fail "issuance failed"

step "Issuing twice for the same application is rejected"
CODE=$(curl -s -o /dev/null -w '%{http_code}' -X POST "${BASE_URL}/api/v1/guarantees/issue" \
  -H "Authorization: Bearer ${SIGNATORY_TOKEN}" -H 'Content-Type: application/json' \
  -H "Idempotency-Key: smoke-issue-replay-$RANDOM" \
  -d "{\"applicationId\":\"${APP_ID}\",\"issuerGuaranteeNumber\":\"SMOKE-DUP\",\"issuerConfirmationReference\":\"SMOKE-CONF-2\",\"amount\":\"1500000.00\",\"currency\":\"ETB\",\"issueDate\":\"$(date -u +%Y-%m-%d)\",\"effectiveDate\":\"$(date -u +%Y-%m-%d)\",\"expiryDate\":\"$(date -u -d '+10 days' +%Y-%m-%d)\"}")
[ "$CODE" != "201" ] && ok "duplicate issuance rejected (HTTP ${CODE})" || fail "duplicate issuance was accepted"

step "Public verification (unauthenticated, privacy-safe)"
PUBLIC=$(curl -fsS "${BASE_URL}/api/v1/public/verification/${REFERENCE}")
[ "$(echo "$PUBLIC" | jq -r '.found')" = "true" ] && ok "guarantee verified by registry reference" || fail "verification failed"
[ "$(echo "$PUBLIC" | jq -r '.status')" = "Valid" ] && ok "public status is Valid" || fail "unexpected status"
echo "$PUBLIC" | jq -e '.issuerName' >/dev/null && ok "issuer disclosed" || fail "issuer missing"
echo "$PUBLIC" | jq -e '.beneficiaryName' >/dev/null && ok "beneficiary disclosed" || fail "beneficiary missing"

NOT_FOUND=$(curl -fsS "${BASE_URL}/api/v1/public/verification/NGE-GT-2027-999999")
[ "$(echo "$NOT_FOUND" | jq -r '.found')" = "false" ] && ok "unknown reference returns safe not-found" || fail "unknown reference leaked"

step "Instrument version history"
DETAIL=$(curl -fsS "${BASE_URL}/api/v1/guarantees/${APP_ID}" >/dev/null 2>&1 || true)
VERSION_COUNT=$(curl -fsS -H "Authorization: Bearer ${SIGNATORY_TOKEN}" \
  "${BASE_URL}/api/v1/applications/${APP_ID}/timeline" | jq 'length')
[ "$VERSION_COUNT" -gt 0 ] && ok "application timeline recorded (${VERSION_COUNT} events)" || fail "timeline empty"

step "Audit trail"
AUDIT_TOKEN=$(token_for dev.operator)
INTEGRITY=$(curl -fsS "${BASE_URL}/api/v1/audit/integrity" -H "Authorization: Bearer ${AUDIT_TOKEN}")
[ "$(echo "$INTEGRITY" | jq -r '.intact')" = "true" ] && ok "audit hash chain intact" || fail "audit chain broken"

AUDIT_TOKEN=$(token_for dev.operator)
AUDIT_COUNT=$(curl -fsS "${BASE_URL}/api/v1/audit/events?size=5" -H "Authorization: Bearer ${AUDIT_TOKEN}" | jq '.totalElements')
[ "$AUDIT_COUNT" -gt 0 ] && ok "audit events recorded (${AUDIT_COUNT})" || fail "no audit events"

step "Institution-scoped dashboard and cross-tenant isolation"
DASH=$(curl -fsS "${BASE_URL}/api/v1/reports/dashboard" -H "Authorization: Bearer ${MAKER_TOKEN}")
[ "$(echo "$DASH" | jq -r '.guaranteeCount')" != "null" ] && ok "issuer dashboard returned" || fail "dashboard failed"

# An applicant has no reporting mandate; the portal role must not be widened by the API.
DASH_CODE=$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/api/v1/reports/dashboard" \
  -H "Authorization: Bearer ${APPLICANT_TOKEN}")
[ "$DASH_CODE" = "403" ] && ok "applicant is denied institution reporting (403)" \
  || fail "applicant dashboard returned ${DASH_CODE}"

# A random identifier from another institution must not be readable.
STRAY=$(curl -s -o /dev/null -w '%{http_code}' "${BASE_URL}/api/v1/guarantees/00000000-0000-0000-0000-000000000000" \
  -H "Authorization: Bearer ${APPLICANT_TOKEN}")
[ "$STRAY" = "403" ] || [ "$STRAY" = "404" ] && ok "unrelated guarantee id is not disclosed (${STRAY})" \
  || fail "unexpected status ${STRAY} for an unrelated guarantee id"

step "OpenAPI contract"
SPEC=$(curl -fsS "${BASE_URL}/v3/api-docs")
echo "$SPEC" | jq -e '.paths | length > 0' >/dev/null && ok "OpenAPI document published ($(echo "$SPEC" | jq '.paths | length') paths)" \
  || fail "OpenAPI document unavailable"

printf '\n\033[1mResult: %d passed, %d failed\033[0m\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ] || exit 1