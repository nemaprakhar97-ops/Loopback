import { api, managers } from "@/lib/server";
export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return api(() => managers(request));
}
export const POST = GET;
