import { SignupForm } from "./signup-form";
import { safeNext } from "@/lib/billing/plans";
export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <SignupForm next={safeNext((await searchParams).next)} />;
}
