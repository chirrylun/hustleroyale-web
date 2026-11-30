import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

/** Plain anon client: the admin functions check their own token, so no player session is involved. */
export const adminDb = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });

export async function adminToken() {
  return (await cookies()).get("prpg-admin")?.value ?? "";
}
