import { api, deleteReview, updateReview } from "@/lib/server";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id: string }> };
export async function PATCH(request: Request, context: Context) {
  return api(async () => updateReview(request, (await context.params).id));
}
export async function DELETE(request: Request, context: Context) {
  return api(async () => deleteReview(request, (await context.params).id));
}
