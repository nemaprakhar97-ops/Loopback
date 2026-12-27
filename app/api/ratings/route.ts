import { api } from "@/lib/server";
import { suggestRatings } from "@/lib/voice-api";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return api(() => suggestRatings(request));
}
