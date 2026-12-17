import { api, deleteAccount } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function DELETE(request: Request) {
  return api(() => deleteAccount(request));
}
