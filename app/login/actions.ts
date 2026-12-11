"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { authErrorMessage } from "@/lib/supabase/errors";
import { safeNext } from "@/lib/billing/plans";

export type AuthFormState = { error: string } | null;

export async function login(_prevState: AuthFormState, formData: FormData): Promise<AuthFormState> {
  const supabase = await createClient();
  if (!supabase) {
    return { error: "Supabase isn't connected yet — see the setup notes below." };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  try {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: authErrorMessage(error) };
  } catch {
    return { error: "Login service is temporarily unavailable. Please try again later." };
  }

  redirect(safeNext(formData.get("next")));
}
