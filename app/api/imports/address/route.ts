import { api } from "@/lib/server";
import { changeAddress } from "@/lib/imports";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  return api(() => changeAddress(request));
}
