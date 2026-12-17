import { api } from "@/lib/server";
import { inbound } from "@/lib/imports";
export const dynamic = "force-dynamic";
/** Used by the Gmail add-on and Outlook add-in. Authorised only by the user's private key. */
export async function POST(request: Request) {
  return api(() => inbound(request));
}
