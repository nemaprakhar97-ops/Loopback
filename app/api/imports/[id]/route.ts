import { api } from "@/lib/server";
import { handleImport } from "@/lib/imports";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function POST(request: Request, context: Context) {
  return api(async () => handleImport(request, (await context.params).id));
}
