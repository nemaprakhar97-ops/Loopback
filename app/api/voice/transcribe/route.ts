import { api } from "@/lib/server";
import { transcribe } from "@/lib/voice-api";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return api(() => transcribe(request));
}
