"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getHawkUrl } from "@/config/env";
import type { AdminLoginResponseDto } from "@calamo/shared";

export async function loginAction(formData: FormData) {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const res = await fetch(`${getHawkUrl()}/admin/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (!res.ok) {
    redirect("/login?error=1");
  }

  const body = (await res.json()) as AdminLoginResponseDto;
  const cookieStore = await cookies();
  cookieStore.set("condor_token", body.access_token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7, // 7 days
  });

  redirect("/emails/conversations");
}
