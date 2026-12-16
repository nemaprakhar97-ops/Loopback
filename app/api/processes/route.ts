import { api, createProcess, listProcesses } from "@/lib/server";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  return api(() => listProcesses(request));
}
export async function POST(request: Request) {
  return api(() => createProcess(request));
}
