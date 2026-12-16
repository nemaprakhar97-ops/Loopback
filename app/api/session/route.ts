import { api, json, session } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(async () => json(await session(request)));
}
