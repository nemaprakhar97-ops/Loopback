import { api, deleteProcess, updateProcess } from "@/lib/server";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  return api(async () => updateProcess(request, (await context.params).id));
}
export async function DELETE(request: Request, context: Context) {
  return api(async () => deleteProcess(request, (await context.params).id));
}
