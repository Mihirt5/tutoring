import { redirect } from "next/navigation";
import { SignupForm } from "./signup-form";
import { safeNext } from "@/lib/billing/plans";
import { currentUser } from "@/lib/billing/server";
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await currentUser().catch(() => null)) redirect(next);
  return <SignupForm next={next} />;
}
