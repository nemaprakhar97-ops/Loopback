import { api } from "@/lib/server";
import { clearConfirmation, listImports } from "@/lib/imports";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(() => listImports(request));
}
/** Clears a forwarding confirmation code once the user has used it. */
export async function DELETE(request: Request) {
  return api(() => clearConfirmation(request));
}
