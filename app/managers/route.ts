import html from "./page-content.json";
import { NAV_CSS, NAV_HTML, setupNav } from "@/lib/nav";

const oldNav = /<div class="lbbar">[\s\S]*?<\/nav><\/div>/;
if (!oldNav.test(html.html)) throw new Error("Managers page: navigation bar not found");
const page = html.html
  .replace(oldNav, () => "<style>" + NAV_CSS + "</style>" + NAV_HTML)
  .replace("</html>", () => "<script>(" + setupNav.toString() + ")(document)</script></html>");

export function GET() {
  return new Response(page, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
