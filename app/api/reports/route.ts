import { api, createReport, listReports } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(() => listReports(request));
}
export async function POST(request: Request) {
  return api(() => createReport(request));
}
