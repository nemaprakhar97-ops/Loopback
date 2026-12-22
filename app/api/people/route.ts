import { api } from "@/lib/server";
import { findPeople } from "@/lib/voice-api";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return api(() => findPeople(request));
}
