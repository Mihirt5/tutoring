import { readFileSync } from "node:fs";
import postgres from "postgres";

const url = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
if (!url) throw new Error("Missing billing database connection");
const sql = postgres(url, { ssl: "require", max: 1, connect_timeout: 20 });
const name = "0002_billing.sql";
try {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(421887445)`;
    const [record] = await tx`select name from public._migrations where name = ${name}`;
    if (!record) {
      const [existing] = await tx`select to_regclass('public.billing_accounts') as relation`;
      if (existing.relation) throw new Error("Billing schema exists without migration history; reconcile before deploying");
      await tx.unsafe(readFileSync(new URL("../../supabase/migrations/0002_billing.sql", import.meta.url), "utf8"));
      await tx`insert into public._migrations(name) values (${name})`;
    }
    const [check] = await tx`select
      (select count(*) from pg_class where oid in ('public.billing_accounts'::regclass, 'public.billing_events'::regclass, 'public.feature_usage'::regclass) and relrowsecurity) as protected_tables,
      has_function_privilege('service_role', 'public.claim_feature_usage(uuid,text,text,text,integer)', 'EXECUTE') as server_execute,
      has_function_privilege('anon', 'public.claim_feature_usage(uuid,text,text,text,integer)', 'EXECUTE') as anon_execute,
      has_function_privilege('authenticated', 'public.claim_feature_usage(uuid,text,text,text,integer)', 'EXECUTE') as user_execute`;
    if (Number(check.protected_tables) !== 3 || !check.server_execute || check.anon_execute || check.user_execute) {
      throw new Error("Billing database permission verification failed");
    }
    await tx`notify pgrst, 'reload schema'`;
  });
  console.log("Billing migration applied and permissions verified");
} catch (error) {
  // Connection errors can contain credentials; print only a stable code.
  console.error("Billing migration failed", error.code ?? error.name);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 1 });
}
