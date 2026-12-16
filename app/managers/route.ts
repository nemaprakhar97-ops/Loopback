import html from "./page-content.json";
export function GET() {
  return new Response(html.html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
