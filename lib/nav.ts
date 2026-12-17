// The top navigation bar, shared by the React app (app/page.tsx) and the
// static managers page (app/managers/route.ts). Edit the menu here only.

const logo =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="#6750cf"/><g fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"><path d="M21 18v19a12 12 0 0 0 24 0V26"/><path d="M43 46V27a12 12 0 0 0-24 0v11"/></g></svg>';

type Link = [label: string, href: string];

export const NAV_MENUS: { label: string; links: Link[] }[] = [
  {
    label: "Before joining",
    links: [
      ["Recruiter & interviewer reviews", "/#community"],
      ["Share an interview", "/#review"],
      ["Interview prep", "/managers#prep"],
    ],
  },
  {
    label: "After joining",
    links: [
      ["Manager reviews", "/managers"],
      ["Review a manager", "/managers?write=1"],
    ],
  },
];

export const NAV_LINKS: Link[] = [
  ["Tracker", "/#journal"],
  ["Analytics", "/#analytics"],
];

const esc = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");

export const NAV_HTML =
  '<div class="lbbar"><nav aria-label="Main"><a class="lbbrand" href="/">' +
  logo +
  "Loopback</a>" +
  NAV_MENUS.map(
    (m) =>
      '<details class="lbmenu"><summary>' +
      esc(m.label) +
      "</summary><ul>" +
      m.links.map(([l, h]) => '<li><a href="' + h + '">' + esc(l) + "</a></li>").join("") +
      "</ul></details>",
  ).join("") +
  NAV_LINKS.map(([l, h]) => '<a href="' + h + '">' + esc(l) + "</a>").join("") +
  "</nav></div>";

export const NAV_CSS = `
.lbbar nav{position:relative;z-index:20}
.lbbar .lbmenu{position:relative;margin:0;padding:0;border:0}
.lbbar .lbmenu li{margin:0}
.lbmenu summary{list-style:none;cursor:pointer;font-size:15px;font-weight:600;color:#554f66;white-space:nowrap;display:flex;align-items:center;gap:6px;padding:6px 2px;border-radius:8px}
.lbmenu summary::-webkit-details-marker{display:none}
.lbmenu summary::after{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:translateY(-2px) rotate(45deg);transition:transform .15s}
.lbmenu[open] summary::after{transform:translateY(2px) rotate(-135deg)}
.lbmenu summary:hover,.lbmenu[open] summary{color:#6446c5}
.lbmenu summary:focus-visible{outline:2px solid #6446c5;outline-offset:3px}
.lbmenu ul{position:absolute;top:calc(100% + 10px);left:-12px;min-width:250px;margin:0;padding:8px;list-style:none;background:white;border:1px solid #e3dff1;border-radius:14px;box-shadow:0 14px 34px #2a1f5a1f}
.lbmenu li a{display:block;padding:10px 12px;border-radius:9px;color:#272435}
.lbmenu li a:hover,.lbmenu li a:focus-visible{background:#f3f0fd;color:#5942aa;text-decoration:none}
@media(max-width:950px){.lbbar .lbmenu{position:static}.lbmenu ul{left:0;right:0;top:100%;min-width:0;width:auto}}
@media(max-width:720px){.lbmenu summary{font-size:14px}}
`;

// Plain browser code: runs as a useEffect in the app and is inlined as a
// <script> on the static managers page, so it must not use imports.
export function setupNav(doc: Document): () => void {
  const menus = () => Array.from(doc.querySelectorAll<HTMLDetailsElement>(".lbmenu"));
  const onToggle = (e: Event) => {
    const d = e.target as HTMLDetailsElement;
    if (d.classList?.contains("lbmenu") && d.open)
      for (const m of menus()) if (m !== d) m.open = false;
  };
  const onClick = (e: MouseEvent) => {
    const t = e.target as Element;
    for (const m of menus()) if (!m.contains(t) || t.closest("a")) m.open = false;
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    for (const m of menus())
      if (m.open) {
        m.open = false;
        m.querySelector("summary")?.focus();
      }
  };
  doc.addEventListener("toggle", onToggle, true);
  doc.addEventListener("click", onClick);
  doc.addEventListener("keydown", onKey);
  return () => {
    doc.removeEventListener("toggle", onToggle, true);
    doc.removeEventListener("click", onClick);
    doc.removeEventListener("keydown", onKey);
  };
}
