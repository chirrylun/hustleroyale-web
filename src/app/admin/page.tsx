import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { adminDb, adminToken } from "./db";
import { Dashboard, type Overview } from "./Dashboard";
import { LoginForm } from "./LoginForm";

export const metadata: Metadata = { title: "Admin · Pocket RPG", robots: { index: false, follow: false } };

export default function AdminPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  return (
    <Suspense fallback={<main className="min-h-dvh bg-neutral-950" />}>
      <AdminBody searchParams={searchParams} />
    </Suspense>
  );
}

async function AdminBody({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await connection();
  const token = await adminToken();
  const days = [1, 7, 14, 30, 90].includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 14;
  const data = token ? (await adminDb().rpc("admin_overview", { p_token: token, p_days: days })).data : null;
  return (
    <main className="min-h-dvh bg-neutral-950 px-4 pb-16 text-neutral-100 [font-family:system-ui,sans-serif]">
      {data ? <Dashboard data={data as Overview} days={days} /> : <LoginForm />}
    </main>
  );
}
