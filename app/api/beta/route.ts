import { api, beta } from "@/lib/server";
export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return api(() => beta(request));
}
export const POST = GET;
export const PATCH = GET;
