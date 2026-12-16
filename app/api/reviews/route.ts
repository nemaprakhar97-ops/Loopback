import { api, createReview, listReviews } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(() => listReviews(request));
}
export async function POST(request: Request) {
  return api(() => createReview(request));
}
