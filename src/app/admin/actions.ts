"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { adminDb } from "./db";

const COOKIE = "prpg-admin";

const adminToken = async () => (await cookies()).get(COOKIE)?.value ?? "";

export async function login(_: string | null, form: FormData): Promise<string | null> {
  const { data, error } = await adminDb().rpc("admin_login", { p_username: String(form.get("username") ?? "").trim(), p_password: String(form.get("password") ?? "") });
  if (error || typeof data !== "string") return error?.message.includes("locked") ? "Too many tries. Wait 15 minutes." : "Wrong username or password.";
  (await cookies()).set(COOKIE, data, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "strict", path: "/admin", maxAge: 12 * 3600 });
  redirect("/admin");
}

export async function logout() {
  const t = await adminToken();
  if (t) await adminDb().rpc("admin_logout", { p_token: t });
  (await cookies()).delete({ name: COOKIE, path: "/admin" });
  redirect("/admin");
}

export async function loadTimeline(userId: string) {
  const { data, error } = await adminDb().rpc("admin_user_timeline", { p_token: await adminToken(), p_user: userId });
  return error ? null : (data as { t: string; session: string; name: string; path: string | null; props: Record<string, unknown> }[]);
}
