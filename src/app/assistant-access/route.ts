import { createHash, randomBytes } from "node:crypto";
import { getSessionUser } from "@/lib/auth/session";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const challenge = new URL(request.url).searchParams.get("challenge");
  if (!challenge || !/^[a-f0-9]{64}$/.test(challenge))
    return new Response("Start sign-in from Case Assistant.", {status:400});
  const user = await getSessionUser();
  if (!user) return new Response(null,{status:303,headers:{Location:"/login?next="+encodeURIComponent("/assistant-access?challenge="+challenge),"Cache-Control":"no-store"}});
  if (!user.role)
    return new Response("Sign in to Case Tracker first, then reopen the workspace from Case Assistant.",{status:401});
  const db = createSupabaseAdminClient();
  if (!db) return new Response("Sign-in unavailable", {status:503});
  const code = randomBytes(32).toString("hex");
  const {error} = await db.from("cw_sessions").insert({
    actor:user.id, email:user.email.toLowerCase(), challenge,
    token:createHash("sha256").update(code).digest("hex")
  });
  if(error) return new Response("Could not start session", {status:503});
  return new Response(null,{status:303,headers:{
    "Cache-Control":"no-store","Referrer-Policy":"no-referrer",
    Location:"https://ai-case-assistant-production.up.railway.app/workspace.html#"+code
  }});
}
