import assert from "node:assert/strict";
import {
  assertIsolatedVerifyTarget,
  extractSupabaseProjectRef,
  isBlockedSupabaseProjectRef,
} from "./isolatedVerifyGuard";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (e) {
    console.error(`FAIL - ${name}`);
    throw e;
  }
}

test("extracts hosted project ref and local", () => {
  assert.equal(
    extractSupabaseProjectRef("https://ztjszfpnnrqjnuaytqvt.supabase.co"),
    "ztjszfpnnrqjnuaytqvt",
  );
  assert.equal(
    extractSupabaseProjectRef(
      "postgresql://postgres:secret@db.abcd1234.supabase.co:5432/postgres",
    ),
    "abcd1234",
  );
  assert.equal(extractSupabaseProjectRef("http://127.0.0.1:54321"), "local");
});

test("blocks the production-equivalent project", () => {
  assert.equal(isBlockedSupabaseProjectRef("ztjszfpnnrqjnuaytqvt"), true);
  assert.equal(isBlockedSupabaseProjectRef("someotherproj"), false);
});

test("assert refuses production even with isolated flag", () => {
  assert.throws(
    () =>
      assertIsolatedVerifyTarget({
        supabaseUrl: "https://ztjszfpnnrqjnuaytqvt.supabase.co",
        isolatedFlag: "1",
      }),
    /production-equivalent/,
  );
});

test("assert refuses when isolated flag is missing", () => {
  assert.throws(
    () =>
      assertIsolatedVerifyTarget({
        supabaseUrl: "https://abcd1234.supabase.co",
        isolatedFlag: null,
      }),
    /COMPASS_VERIFY_ISOLATED/,
  );
});

test("assert allows a different hosted project", () => {
  const got = assertIsolatedVerifyTarget({
    supabaseUrl: "https://abcd1234.supabase.co",
    databaseUrl: "postgresql://postgres:x@db.abcd1234.supabase.co:5432/postgres",
    isolatedFlag: "1",
  });
  assert.equal(got.supabaseRef, "abcd1234");
  assert.equal(got.databaseRef, "abcd1234");
});

console.log(`\n${passed} passed`);
