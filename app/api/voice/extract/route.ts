import { api } from "@/lib/server";
import { extract } from "@/lib/voice-api";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return api(() => extract(request));
}
