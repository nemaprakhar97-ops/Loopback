import { api } from "@/lib/server";
import { changeResponseSharing, responseSharing } from "@/lib/response-sharing";
export const dynamic = "force-dynamic";
export function GET(request: Request) {
  return api(() => responseSharing(request));
}
export function POST(request: Request) {
  return api(() => changeResponseSharing(request));
}
