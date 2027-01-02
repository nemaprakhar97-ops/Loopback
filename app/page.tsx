"use client";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  Activity,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  Check,
  CircleCheck,
  Clock3,
  Columns3,
  Download,
  ExternalLink,
  FileText,
  Flag,
  Info,
  List,
  LockKeyhole,
  Menu,
  MessageCircle,
  MessagesSquare,
  MoreHorizontal,
  NotebookPen,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import {
  CHANNELS,
  CLOSED_STAGES,
  STAGES,
  type ExperienceReview,
  type Interview,
  type Session,
  type Stage,
  type Answer,
  type CompanyHr,
  type Round,
} from "@/lib/types";
import {
  CSV_FIELDS,
  csvText,
  dateAt,
  dueText,
  emptyInterview,
  initials,
  makeExampleResponses,
  makeExampleReviews,
  makeExamples,
  parseCsv,
  personKey,
  prettyDate,
} from "@/components/loopback/data";
import Analytics, { sources } from "@/components/loopback/analytics";
import cover from "./cover.json";
import { NAV_CSS, NAV_HTML, setupNav } from "@/lib/nav";
import Directory from "@/components/loopback/directory";
import FixStep from "@/components/loopback/fix-step";
import OwnContacts from "@/components/loopback/own-contacts";
import OwnWaits from "@/components/loopback/own-waits";
import { HrRatings, InterviewerRatings } from "@/components/loopback/review-ratings";
import {
  HR_QUESTIONS,
  applyToRounds,
  hrScore,
  ratedRounds,
  withScores,
  type Suggestion,
} from "@/lib/ratings";
import CheckIns from "@/components/loopback/checkins";
import ResponseSharing from "@/components/loopback/response-sharing";
import EmailImport from "@/components/loopback/email-import";
import CompanyGroups, { Scale } from "@/components/loopback/company-groups";
import { stepsFor } from "@/lib/groups";
import { checkIns, type CheckInAnswer } from "@/lib/tracker";
import type { CompanyResponses } from "@/lib/response-times";
import { COMPANY_MIN, companyStats, viaAgency, type CompanyStats } from "@/lib/levels";
import { parseProfileHash, type RecruiterKind } from "@/lib/recruiters";
import Entry, { RoundSummary } from "@/components/loopback/rounds";
import { estimate } from "@/lib/types";
import VoiceNote, { VoiceFilled } from "@/components/loopback/voice-note";
import { MAX_TRANSCRIPT, applyDetails, likelyEntries, type VoiceDetails } from "@/lib/voice";
import InterviewNudge from "@/components/loopback/interview-nudge";
import { askLater, interviewsToReview, type NudgeMemory } from "@/lib/nudge";
import Founder from "@/components/loopback/founder";
function track(detail: string) {
  window.dispatchEvent(new CustomEvent("loopback-action", { detail }));
}
// The home page shows fictional examples only to people without applications of their own.
const coverWithoutExamples = cover.home.replace(/<!--example-->[\s\S]*?<!--\/example-->/g, "");
const NUDGE_KEY = "loopback.nudge.v1";
function nudgeMemory(): NudgeMemory {
  try {
    return (JSON.parse(localStorage.getItem(NUDGE_KEY) || "{}") as NudgeMemory) || {};
  } catch {
    return {};
  }
}
type View = "founder" | "home" | "analytics" | "journal" | "community" | "about" | "moderation";
type Draft = {
  rating: number;
  promised: "yes" | "no" | "";
  onTime: "yes" | "no" | "not-applicable" | "";
  closure: "yes" | "no" | "ongoing";
  feedback: ExperienceReview["feedback"];
  informed?: Answer;
  schedule?: Answer;
  followup?: Answer;
  period: string;
  /** Set when the company's own HR is rated next to an agency recruiter. */
  companyHr?: HrPart | null;
};
/** One person's HR answers in the form. */
type HrPart = Omit<Draft, "period" | "companyHr"> & { coordinator: string };
const EMPTY_HR: HrPart = {
  coordinator: "",
  rating: 0,
  promised: "",
  onTime: "",
  closure: "ongoing",
  feedback: "None",
};
/** The form's required selects guarantee answers before this is used. */
const finishedHr = (x: HrPart): CompanyHr => ({
  ...x,
  coordinator: x.coordinator.trim(),
  rating: x.rating || hrScore(x),
  promised: x.promised || "no",
  onTime: x.promised === "no" ? "not-applicable" : x.onTime || "not-applicable",
});
type CompanyFeed = {
  minimum: number;
  companies: CompanyStats[];
  responses: CompanyResponses[];
};
type Profile = { title: string; items: ExperienceReview[] };
type Report = {
  id: string;
  reviewId: string;
  reason: string;
  status: string;
  createdAt: string;
  review?: ExperienceReview;
};
async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (data as { error?: string })?.error || "Something went wrong. Please try again.",
    );
  return data as T;
}
function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className={`stage-badge stage-${stage.toLowerCase().replace(/\s+/g, "-")}`}>
      <span />
      {stage}
    </span>
  );
}
function Stars({ value }: { value: number }) {
  return (
    <span className="stars" aria-label={`${value} out of 5 for communication`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={14}
          fill={n <= value ? "currentColor" : "none"}
          className={n > value ? "empty-star" : ""}
        />
      ))}
    </span>
  );
}
function Modal({
  title,
  subtitle,
  children,
  footer,
  onClose,
  wide = false,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const timer = window.setTimeout(
      () =>
        ref.current?.querySelector<HTMLElement>("input,select,textarea,button,a[href]")?.focus(),
      30,
    );
    function key(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
      if (e.key !== "Tab") return;
      const items = Array.from(
        ref.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]',
        ) || [],
      ).filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && document.activeElement === items[items.length - 1]) {
        e.preventDefault();
        items[0].focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      clearTimeout(timer);
      document.body.style.overflow = old;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`modal ${wide ? "wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        ref={ref}
      >
        <header className="modal-header">
          <div>
            <h2 id="dialog-title">{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Close dialog">
            <X size={20} />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-footer">{footer}</footer>}
      </div>
    </div>
  );
}
function Field({
  label,
  children,
  help,
  full = false,
}: {
  label: string;
  children: ReactNode;
  help?: string;
  full?: boolean;
}) {
  return (
    <label className={`form-field ${full ? "full" : ""}`}>
      <span className="field-label">{label}</span>
      {children}
      {help && <span className="field-help">{help}</span>}
    </label>
  );
}

export default function Home() {
  useEffect(() => {
    if (!document.querySelector("script[src='/beta.js']")) {
      const tag = document.createElement("script");
      tag.src = "/beta.js";
      document.body.appendChild(tag);
    }
  }, []);
  const [view, setView] = useState<View>("home");
  const [session, setSession] = useState<Session>({ signedIn: false, name: "Your workspace" });
  const [loading, setLoading] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [companies, setCompanies] = useState<CompanyFeed>({
    minimum: COMPANY_MIN,
    companies: [],
    responses: [],
  });
  const [shareRounds, includeRounds] = useState(false);
  const [afterSave, setAfterSave] = useState(false);
  function applyFeed(feed: { unlocked: boolean; reviews: ExperienceReview[] }) {
    setUnlocked(feed.unlocked);
    setReviews(feed.reviews);
    setProfile(null);
  }
  async function reloadFeed() {
    applyFeed({ unlocked: false, reviews: [] });
    try {
      applyFeed(await api<{ unlocked: boolean; reviews: ExperienceReview[] }>("/api/reviews"));
    } catch {
      notify("Refresh to see the latest community access.", true);
    }
  }
  function contribute() {
    switchMode("real");
    setChooseReview(true);
  }
  const [processes, setProcesses] = useState<Interview[]>([]);
  const [reviews, setReviews] = useState<ExperienceReview[]>([]);
  // Entries already reviewed, straight from the server: the community feed can leave some out.
  const [reviewedIds, setReviewedIds] = useState<string[]>([]);
  // Interviews the "how did it go?" pop-up still has to ask about on this visit.
  const [nudges, setNudges] = useState<{ ids: string[]; at: number } | null>(null);
  const nudged = useRef(false);
  const [examples, setExamples] = useState<Interview[]>([]);
  const [exampleReviews, setExampleReviews] = useState<ExperienceReview[]>([]);
  const [mode, setMode] = useState<"demo" | "real">("demo");
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("All stages");
  const [layout, setLayout] = useState<"companies" | "agencies" | "table" | "board">("companies");

  const [mobileOpen, setMobileOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; error?: boolean } | null>(null);
  const [editor, setEditor] = useState<Interview | null>(null);
  const [editingExisting, setEditingExisting] = useState(false);
  // Voice note: `speaking` holds the entry it is for ("" for any); `voice` what it filled.
  const [speaking, setSpeaking] = useState<string | null>(null);
  const [voice, setVoice] = useState<{
    details: VoiceDetails;
    transcript: string;
    target: string;
    options: Interview[];
  } | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"timeline" | "notes">("timeline");
  const [newUpdate, setNewUpdate] = useState({
    title: "",
    detail: "",
    date: dateAt(),
    nextUpdate: "",
    from: "" as "" | "automated" | "person",
  });
  const [showUpdate, setShowUpdate] = useState(false);
  const [reviewing, setReviewing] = useState<{
    process: Interview;
    existing?: ExperienceReview;
  } | null>(null);
  // The candidate's own words and interviewer answers while rating. The words stay private.
  const [account, setAccount] = useState("");
  const [reviewRounds, setReviewRounds] = useState<Round[]>([]);
  const [suggesting, setSuggesting] = useState(false);
  const [suggested, setSuggested] = useState("");
  const [draft, setDraft] = useState<Draft>({
    rating: 0,
    promised: "yes",
    onTime: "yes",
    closure: "ongoing",
    feedback: "None",
    period: dateAt().slice(0, 7),
  });
  const [reviewStep, setReviewStep] = useState<"write" | "preview">("write");
  const [consent, setConsent] = useState(false);
  const [chooseReview, setChooseReview] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  // Set while the URL names one recruiter or agency, such as #recruiters/agency/<key>.
  const [recruiterRoute, setRecruiterRoute] = useState<{
    kind: RecruiterKind;
    key: string;
  } | null>(null);
  const [reporting, setReporting] = useState<ExperienceReview | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: "interview" | "review";
    id: string;
    demo: boolean;
    title: string;
  } | null>(null);
  const [reports, setReports] = useState<Report[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const importRef = useRef<HTMLInputElement>(null);
  function notify(text: string, error = false) {
    setToast({ text, error });
  }
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => setupNav(document), []);
  useEffect(() => {
    let live = true;
    function route() {
      const hash = location.hash.slice(1);
      const recruiter = parseProfileHash(hash);
      setRecruiterRoute(recruiter);
      const next = recruiter
        ? "community"
        : hash === "review"
          ? "journal"
          : ["analytics", "journal", "community", "about", "founder"].includes(hash)
            ? (hash as View)
            : "home";
      if (hash === "review") {
        switchMode("real");
        history.replaceState(null, "", "/#journal");
      }
      setProfile(null);
      setView(next);
      setChooseReview(hash === "review");
      setSelectedId(null);
      window.scrollTo(0, 0);
      if (hash === "prep") location.replace("/managers#prep");
    }
    route();
    window.addEventListener("hashchange", route);
    function read<T>(key: string, fallback: T): T {
      try {
        const v = localStorage.getItem(key);
        return v ? (JSON.parse(v) as T) : fallback;
      } catch {
        return fallback;
      }
    }
    const demo = read<Interview[]>("loopback.examples.in.v3", makeExamples());
    const stories = read<ExperienceReview[]>(
      "loopback.example-reviews.in.v3",
      makeExampleReviews(),
    );
    setExamples(
      Array.isArray(demo)
        ? demo.map((x) => ({ ...makeExamples().find((e) => e.id === x.id), ...x }))
        : makeExamples(),
    );
    setExampleReviews(Array.isArray(stories) ? stories : makeExampleReviews());
    if (read<string>("loopback.mode.v1", "demo") === "real") setMode("real");
    async function load() {
      const result = await Promise.allSettled([
        api<Session>("/api/session"),
        api<{ unlocked: boolean; reviews: ExperienceReview[] }>("/api/reviews"),
        api<CompanyFeed>("/api/companies"),
      ]);
      if (!live) return;
      if (result[1].status === "fulfilled") applyFeed(result[1].value);
      if (result[2].status === "fulfilled") setCompanies(result[2].value);
      if (result[0].status === "fulfilled") {
        const who = result[0].value;
        setSession(who);
        if (who.signedIn)
          try {
            const data = await api<{ processes: Interview[]; reviewed: string[] }>(
              "/api/processes",
            );
            if (!live) return;
            setReviewedIds(data.reviewed);
            setProcesses(data.processes);
            if (data.processes.length) setMode("real");
          } catch (e) {
            notify((e as Error).message, true);
          }
      } else
        notify(
          "The example workspace is available. Your saved journal could not be loaded yet.",
          true,
        );
      if (live) setLoading(false);
    }
    void load();
    return () => {
      live = false;
      window.removeEventListener("hashchange", route);
    };
  }, []);
  // Every time the tracker opens, ask about interviews that have no review yet.
  // Signed-out visitors get the sign-up pop-up instead, so the two never meet.
  useEffect(() => {
    if (view !== "journal") {
      nudged.current = false;
      setNudges(null);
      return;
    }
    if (loading || nudged.current) return;
    nudged.current = true;
    // "Share an interview" opens the tracker with its own dialog.
    if (!session.signedIn || mode !== "real" || chooseReview) return;
    const ids = interviewsToReview(processes, reviewedIds, nudgeMemory(), dateAt()).map(
      (p) => p.id,
    );
    if (!ids.length) return;
    setNudges({ ids, at: 0 });
    track("nudge_shown");
  }, [view, loading]);
  function nextNudge() {
    setNudges((n) => (n && n.at + 1 < n.ids.length ? { ...n, at: n.at + 1 } : null));
  }
  function silenceNudge(id: string, until: string) {
    try {
      localStorage.setItem(NUDGE_KEY, JSON.stringify({ ...nudgeMemory(), [id]: until }));
    } catch {}
    track("nudge_dismissed");
    nextNudge();
  }
  function persistExamples(next: Interview[]) {
    setExamples(next);
    try {
      localStorage.setItem("loopback.examples.in.v3", JSON.stringify(next));
    } catch {
      notify("Example changes could not be saved in this browser.", true);
    }
  }
  function persistExampleReviews(next: ExperienceReview[]) {
    setExampleReviews(next);
    try {
      localStorage.setItem("loopback.example-reviews.in.v3", JSON.stringify(next));
    } catch {
      notify("Example changes could not be saved in this browser.", true);
    }
  }
  function switchMode(next: "demo" | "real") {
    setMode(next);
    setSelectedId(null);
    try {
      localStorage.setItem("loopback.mode.v1", JSON.stringify(next));
    } catch {}
  }
  function navigate(next: View) {
    if (next !== "moderation") history.pushState(null, "", "/#" + next);
    setRecruiterRoute(null);
    window.dispatchEvent(new Event("loopback-view"));
    setView(next);
    window.scrollTo(0, 0);
    setMobileOpen(false);
    setSelectedId(null);
    if (next === "moderation") void loadReports();
  }
  async function loadReports() {
    try {
      setReports((await api<{ reports: Report[] }>("/api/reports")).reports);
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  async function moderate(id: string, action: "dismiss" | "hide") {
    setBusy(true);
    try {
      await api(`/api/reports/${id}`, { method: "PATCH", body: JSON.stringify({ action }) });
      setReports((p) => p.filter((r) => r.id !== id));
      await reloadFeed();
      notify(action === "hide" ? "Review hidden from Community." : "Report dismissed.");
    } catch (e) {
      notify((e as Error).message, true);
    } finally {
      setBusy(false);
    }
  }
  const records = mode === "demo" ? examples : processes;
  const active = records.filter((p) => !CLOSED_STAGES.includes(p.stage));
  const due = active.filter((p) => p.nextUpdate && p.nextUpdate <= dateAt());
  const interviewCount = records.filter(
    (p) => p.interviewed === true || ["Interviewing", "Assignment", "Offer"].includes(p.stage),
  ).length;
  const allReviews = [...reviews, ...exampleReviews];
  const exampleCompanies = companyStats(
    exampleReviews.map((review) => ({ owner: review.id, review })),
    1,
  );
  // Someone with their own applications sees real data only, even when there is little of it.
  const ownData = session.signedIn && processes.length > 0;
  const reviewsDemo = !reviews.length && !ownData;
  const companiesDemo = !companies.companies.length && !companies.responses.length && !ownData;
  const myReviewCount = (mode === "demo" ? exampleReviews : reviews).filter((r) => r.mine).length;
  const visibleRecords = records.filter(
    (p) =>
      (stageFilter === "All stages" || p.stage === stageFilter) &&
      `${p.company} ${p.role} ${p.coordinator} ${p.agency}`
        .toLowerCase()
        .includes(search.toLowerCase()),
  );
  const nextUpdates = active
    .filter((p) => p.nextUpdate)
    .sort((a, b) => a.nextUpdate.localeCompare(b.nextUpdate))
    .slice(0, 4);
  const selected = records.find((p) => p.id === selectedId);
  const nudge = nudges && processes.find((p) => p.id === nudges.ids[nudges.at]);
  const profileReviews = profile?.items || [];
  /** Opens the form filled from a voice note, on an existing entry or a new one. */
  function fillFrom(
    details: VoiceDetails,
    transcript: string,
    options: Interview[],
    target: string,
  ) {
    const existing = options.find((p) => p.id === target);
    setVoice({ details, transcript, options, target: existing?.id || "" });
    setEditingExisting(!!existing);
    setAfterSave(false);
    setFormError("");
    setSelectedId(null);
    setSpeaking(null);
    setEditor(
      applyDetails(
        existing || { ...emptyInterview(), appliedDate: "", rounds: [] },
        details,
        transcript,
        dateAt(),
      ),
    );
  }
  function voiceFilled(details: VoiceDetails, transcript: string) {
    const { options, match } = likelyEntries(processes, details);
    const chosen = processes.find((p) => p.id === speaking);
    // Started from an entry: that entry is the default even if the name was misheard.
    const list = chosen && !options.includes(chosen) ? [chosen, ...options] : options;
    track("voice_filled");
    fillFrom(details, transcript, list, chosen?.id || match?.id || "");
  }
  function openEditor(interview?: Interview, forReview = false) {
    setVoice(null);
    setAfterSave(forReview);
    setFormError("");
    setEditingExisting(!!interview);
    setEditor(
      interview
        ? { ...interview, events: [...interview.events] }
        : // New entries start as "Applied" with no rounds, so an application is never
          // counted as an interview until the candidate records one.
          { ...emptyInterview(), quick: false, rounds: [] },
    );
    setSelectedId(null);
  }
  async function saveInterview(e: FormEvent) {
    e.preventDefault();
    if (!editor) return;
    setBusy(true);
    setFormError("");
    try {
      if (!editor.company.trim() || !editor.role.trim())
        throw new Error("Add a company and role to continue.");
      if (
        editor.linkedinUrl &&
        !/^https:\/\/(?:[a-z0-9-]+\.)?linkedin\.com\/in\/[a-z0-9_%\-]+\/?(?:\?.*)?$/i.test(
          editor.linkedinUrl,
        )
      )
        throw new Error("Use a LinkedIn profile URL such as https://www.linkedin.com/in/name/.");
      const linked =
        !!voice &&
        (!!editor.linkedinUrl || !!editor.rounds?.some((r) => r.people.some((m) => m.linkedinUrl)));
      if (editor.stage === "Interviewing" || editor.rounds?.length) editor.interviewed = true;
      if (editor.stage === "Offer") editor.offered = true;
      if (editingExisting && editor.isDemo) {
        persistExamples(examples.map((p) => (p.id === editor.id ? editor : p)));
        track("demo_edited");
        notify("Example interview updated in this browser.");
      } else {
        if (!session.signedIn) throw new Error("Sign in to save your private journal.");
        const { process } = await api<{ process: Interview }>(
          editingExisting ? `/api/processes/${editor.id}` : "/api/processes",
          { method: editingExisting ? "PATCH" : "POST", body: JSON.stringify(editor) },
        );
        setProcesses((prev) =>
          editingExisting
            ? prev.map((p) => (p.id === process.id ? process : p))
            : [process, ...prev],
        );
        if (!editingExisting) {
          track("interview_saved");
          track(editor.quick ? "quick_saved" : "detailed_saved");
        }
        if (linked) track("voice_person_linked");
        switchMode("real");
        if (afterSave) {
          setAfterSave(false);
          startReview(process);
        } else
          notify(
            editingExisting ? "Interview updated." : "Interview added to your private journal.",
          );
      }
      setEditor(null);
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveCheckIn(next: Interview, answer: CheckInAnswer) {
    try {
      if (next.isDemo) persistExamples(examples.map((p) => (p.id === next.id ? next : p)));
      else {
        const { process } = await api<{ process: Interview }>(`/api/processes/${next.id}`, {
          method: "PATCH",
          body: JSON.stringify(next),
        });
        setProcesses((prev) => prev.map((p) => (p.id === process.id ? process : p)));
        track("checkin_" + answer);
      }
      notify(
        answer === "replied"
          ? "Reply recorded on the timeline."
          : answer === "waiting"
            ? "We'll ask again in 3 days."
            : "Marked as no reply.",
      );
    } catch (error) {
      notify((error as Error).message, true);
    }
  }
  /**
   * Saves a correction and refreshes the public averages. When one entry held two
   * applications, `added` is the second one: it is created first, so nothing is lost if
   * the other save fails.
   */
  async function saveOwn(next: Interview, added?: Omit<Interview, "id">) {
    try {
      if (added) {
        const { process } = await api<{ process: Interview }>("/api/processes", {
          method: "POST",
          body: JSON.stringify(added),
        });
        setProcesses((prev) => [process, ...prev]);
      }
      const { process } = await api<{ process: Interview }>(`/api/processes/${next.id}`, {
        method: "PATCH",
        body: JSON.stringify(next),
      });
      setProcesses((prev) => prev.map((p) => (p.id === process.id ? process : p)));
      notify(added ? "Saved as two applications." : "Saved in your tracker.");
      api<CompanyFeed>("/api/companies").then(setCompanies, () => {});
      return true;
    } catch (error) {
      notify((error as Error).message, true);
      return false;
    }
  }
  async function addUpdate(e: FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setFormError("");
    const updated = {
      ...selected,
      lastContact: newUpdate.date,
      nextUpdate: newUpdate.nextUpdate || selected.nextUpdate,
      events: [
        ...selected.events,
        {
          id: crypto.randomUUID(),
          date: newUpdate.date,
          title: newUpdate.title,
          detail: newUpdate.detail,
          ...(newUpdate.from ? { from: newUpdate.from } : {}),
        },
      ],
    };
    try {
      if (selected.isDemo)
        persistExamples(examples.map((p) => (p.id === selected.id ? updated : p)));
      else {
        const { process } = await api<{ process: Interview }>(`/api/processes/${selected.id}`, {
          method: "PATCH",
          body: JSON.stringify(updated),
        });
        setProcesses((prev) => prev.map((p) => (p.id === process.id ? process : p)));
      }
      setShowUpdate(false);
      setNewUpdate({ title: "", detail: "", date: dateAt(), nextUpdate: "", from: "" });
      notify("Update added to the private timeline.");
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function startReview(process: Interview, existing?: ExperienceReview) {
    // A profile may show one side of a review. Editing always opens the whole of it.
    const found =
      allReviews.find((r) => r.id === existing?.id) ||
      existing ||
      allReviews.find((r) => r.processId === process.id && r.mine);
    const rounds = process.rounds || [];
    // Interviewers are included by default when named: the preview shows exactly what is shared.
    includeRounds(
      found ? !!found.rounds?.length : rounds.some((r) => r.people.some((m) => m.name.trim())),
    );
    setReviewRounds(rounds);
    setAccount(process.notes);
    setSuggested("");
    setReviewing({ process, existing: found });
    setChooseReview(false);
    setSelectedId(null);
    setProfile(null);
    setFormError("");
    setReviewStep("write");
    setConsent(false);
    setDraft(
      found
        ? {
            rating: found.rating,
            promised: found.promised,
            onTime: found.onTime,
            closure: found.closure,
            feedback: found.feedback,
            informed: found.informed,
            schedule: found.schedule,
            followup: found.followup,
            period: found.period,
            companyHr: found.companyHr,
          }
        : {
            rating: process.hrRating || 0,
            // Left blank on purpose: the contributor must answer, so meters aren't skewed.
            promised: "",
            onTime: "",
            closure:
              process.result === "No response"
                ? "no"
                : CLOSED_STAGES.includes(process.stage)
                  ? "yes"
                  : "ongoing",
            feedback:
              process.quality === "Actionable"
                ? "Actionable"
                : process.quality === "Generic"
                  ? "Generic"
                  : process.quality === "Not requested"
                    ? "Not requested"
                    : process.quality === "Requested, no reply"
                      ? "Requested, no reply"
                      : process.quality === "Unclear or contradictory"
                        ? "Unclear"
                        : process.quality === "Did not reflect the discussion"
                          ? "Disputed"
                          : "None",
            period: (process.lastContact || process.appliedDate || dateAt()).slice(0, 7),
          },
    );
  }
  const overall = draft.rating || hrScore(draft);
  const agencyHr = !!reviewing && viaAgency(reviewing.process);
  // Null when the company's own HR isn't rated, so an edit can also take the rating away.
  const companyHr = agencyHr && draft.companyHr ? finishedHr(draft.companyHr) : null;
  const editCompanyHr = (changes: Partial<HrPart>) =>
    setDraft((d) => ({ ...d, companyHr: { ...EMPTY_HR, ...d.companyHr, ...changes } }));
  /** Asks the server to turn the private account into answers. The candidate checks them. */
  async function suggest() {
    if (!reviewing) return;
    setSuggesting(true);
    setFormError("");
    setSuggested("");
    try {
      const { suggestion } = await api<{ suggestion: Suggestion }>("/api/ratings", {
        method: "POST",
        body: JSON.stringify({
          processId: reviewing.process.id,
          text: account.trim().slice(0, MAX_TRANSCRIPT),
        }),
      });
      const { hr, companyHr: own, people } = suggestion;
      const given = (x: object) => Object.fromEntries(Object.entries(x).filter(([, v]) => v));
      setDraft((d) => ({
        ...d,
        ...(given(hr) as Partial<Draft>),
        ...(hr.promised === "no" ? { onTime: "not-applicable" as const } : {}),
        ...(agencyHr && Object.keys(given(own)).length
          ? {
              companyHr: {
                ...EMPTY_HR,
                ...d.companyHr,
                ...(given(own) as Partial<HrPart>),
                ...(own.promised === "no" ? { onTime: "not-applicable" as const } : {}),
              },
            }
          : {}),
      }));
      setReviewRounds((rounds) => applyToRounds(rounds, people));
      setSuggested("Ratings filled in from your words. Check each one before you continue.");
    } catch (error) {
      // Shown next to the button: the form's own error line is far below on a phone.
      setSuggested((error as Error).message);
    } finally {
      setSuggesting(false);
    }
  }
  function previewReview(e: FormEvent) {
    e.preventDefault();
    setFormError("");
    if (!overall) {
      setFormError("Answer at least two questions about HR, or choose an overall rating.");
      return;
    }
    if (companyHr && !companyHr.rating) {
      setFormError(
        `Answer at least two questions about ${reviewing?.process.company}'s HR, or choose an overall rating.`,
      );
      return;
    }
    setReviewStep("preview");
  }
  async function publishReview() {
    if (!reviewing || !consent) return;
    setBusy(true);
    setFormError("");
    try {
      let p = reviewing.process;
      const rounds = withScores(reviewRounds);
      if (p.isDemo) {
        const story: ExperienceReview = {
          ...draft,
          rating: overall,
          companyHr: companyHr || undefined,
          rounds: shareRounds ? rounds : [],
          id: reviewing.existing?.id || `demo-review-${crypto.randomUUID()}`,
          processId: p.id,
          company: p.company,
          role: p.role,
          coordinator: p.coordinator || "Coordinator not named",
          linkedinUrl: p.linkedinUrl,
          agency: p.agency,
          channel: p.channel,
          outcome: p.stage,
          promised: draft.promised || "no",
          onTime: draft.promised === "no" ? "not-applicable" : draft.onTime || "not-applicable",
          isDemo: true,
          evidence: "Self-reported",
          createdAt: reviewing.existing?.createdAt || new Date().toISOString(),
          mine: true,
        };
        persistExampleReviews([story, ...exampleReviews.filter((r) => r.id !== story.id)]);
        notify("Example review saved in this browser. It remains clearly marked as fictional.");
      } else {
        // The words and the interviewer answers are kept in the private entry first.
        if (account !== p.notes || JSON.stringify(rounds) !== JSON.stringify(p.rounds || [])) {
          const { process } = await api<{ process: Interview }>(`/api/processes/${p.id}`, {
            method: "PATCH",
            body: JSON.stringify({ notes: account, rounds }),
          });
          p = process;
          setProcesses((prev) => prev.map((x) => (x.id === process.id ? process : x)));
        }
        await api<{ review: ExperienceReview }>(
          reviewing.existing ? `/api/reviews/${reviewing.existing.id}` : "/api/reviews",
          {
            method: reviewing.existing ? "PATCH" : "POST",
            body: JSON.stringify({
              ...draft,
              rating: overall,
              companyHr,
              shareRounds,
              processId: p.id,
            }),
          },
        );
        if (!reviewing.existing) track("recruiter_shared");
        setReviewedIds((prev) => [...prev, p.id]);
        await reloadFeed();
        notify("Ratings shared. Thank you for helping other candidates.");
      }
      setReviewing(null);
      navigate("community");
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function removeTarget() {
    if (!deleteTarget) return;
    setBusy(true);
    setFormError("");
    try {
      if (deleteTarget.kind === "interview") {
        if (deleteTarget.demo) {
          persistExamples(examples.filter((p) => p.id !== deleteTarget.id));
          persistExampleReviews(
            exampleReviews.filter((r) => !(r.processId === deleteTarget.id && r.mine)),
          );
        } else {
          await api(`/api/processes/${deleteTarget.id}`, { method: "DELETE" });
          setProcesses((prev) => prev.filter((p) => p.id !== deleteTarget.id));
          await reloadFeed();
        }
        setSelectedId(null);
        notify("Interview deleted.");
      } else {
        if (deleteTarget.demo)
          persistExampleReviews(exampleReviews.filter((r) => r.id !== deleteTarget.id));
        else {
          const entry = reviews.find((r) => r.id === deleteTarget.id)?.processId;
          await api(`/api/reviews/${deleteTarget.id}`, { method: "DELETE" });
          setReviewedIds((prev) => prev.filter((id) => id !== entry));
          await reloadFeed();
        }
        notify("Review removed.");
      }
      setDeleteTarget(null);
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function reportReview(e: FormEvent) {
    e.preventDefault();
    if (!reporting) return;
    setBusy(true);
    setFormError("");
    try {
      if (reporting.isDemo) {
        localStorage.setItem(`loopback.example-report.${reporting.id}`, reportReason);
        notify("Example report saved in this browser. No real person is involved.");
      } else {
        await api("/api/reports", {
          method: "POST",
          body: JSON.stringify({ reviewId: reporting.id, reason: reportReason }),
        });
        notify("Report recorded for review.");
      }
      setReporting(null);
      setReportReason("");
    } catch (error) {
      setFormError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function downloadCsv(template = false) {
    const url = URL.createObjectURL(
      new Blob([csvText(template ? [] : records)], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = template
      ? "loopback-import-template.csv"
      : `loopback-${mode === "demo" ? "examples" : "interviews"}-${dateAt()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(
      template
        ? "CSV template downloaded."
        : "Interview CSV downloaded, including your private notes.",
    );
  }
  async function importCsv(file: File) {
    setBusy(true);
    let imported = 0;
    try {
      if (!session.signedIn)
        throw new Error("Sign in to import interviews into your private journal.");
      if (file.size > 512000) throw new Error("Choose a CSV smaller than 500 KB.");
      const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ""));
      if (rows.length < 2) throw new Error("Add a header row and at least one interview.");
      if (rows.length > 51) throw new Error("Import up to 50 interviews at a time.");
      const headers = rows[0].map((h) =>
        h
          .trim()
          .toLowerCase()
          .replace(/[\s_-]/g, ""),
      );
      if (!headers.includes("company") || !headers.includes("role"))
        throw new Error(
          "The CSV needs company and role columns. Download the template for the format.",
        );
      const pending = rows.slice(1).map((row, i) => {
        const item = emptyInterview();
        for (const key of CSV_FIELDS) {
          const n = headers.indexOf(key.toLowerCase());
          if (n >= 0) (item as unknown as Record<string, unknown>)[key] = (row[n] || "").trim();
        }
        if (!item.company || !item.role) throw new Error(`Row ${i + 2} needs a company and role.`);
        if (!STAGES.includes(item.stage)) throw new Error(`Row ${i + 2}: choose a tracker stage.`);
        if (!CHANNELS.includes(item.channel))
          throw new Error(`Row ${i + 2}: choose a supported communication channel.`);
        for (const key of ["appliedDate", "lastContact", "nextUpdate"] as const)
          if (item[key] && !/^\d{4}-\d{2}-\d{2}$/.test(item[key]))
            throw new Error(`Row ${i + 2}: dates must use YYYY-MM-DD.`);
        return item;
      });
      for (const item of pending) {
        const { process } = await api<{ process: Interview }>("/api/processes", {
          method: "POST",
          body: JSON.stringify(item),
        });
        setProcesses((prev) => [process, ...prev]);
        imported++;
      }
      track("csv_imported");
      switchMode("real");
      notify(`${imported} interview${imported === 1 ? "" : "s"} imported.`);
    } catch (error) {
      if (imported) switchMode("real");
      notify(
        `${imported ? `${imported} imported before stopping. ` : ""}${(error as Error).message}`,
        true,
      );
    } finally {
      setBusy(false);
      if (importRef.current) importRef.current.value = "";
    }
  }

  const signin = (
    <a
      className="button primary"
      href="/signin?return_to=%2F%23journal"
      target="_top"
      onClick={() => switchMode("real")}
    >
      Sign in
    </a>
  );
  const err = formError && <p className="form-error">{formError}</p>;
  const btn = (label: string, fn: () => void, kind = "secondary") => (
    <button type="button" disabled={busy} className={"button " + kind} onClick={fn}>
      {label}
    </button>
  );
  const options = (arr: readonly string[]) =>
    arr.map((x) => (
      <option key={x} value={x}>
        {x || "Choose"}
      </option>
    ));
  const detail = (p: Interview) => {
    setSelectedId(p.id);
    setShowUpdate(false);
    setFormError("");
    setNewUpdate({ title: "", detail: "", date: dateAt(), nextUpdate: "", from: "" });
  };
  const p = reviewing?.process;
  const hrFacts = (r: CompanyHr, outcome?: string) => (
    <div className="fact-grid">
      {[
        ...HR_QUESTIONS.filter((q) => r[q.id]).map((q) => [q.label, r[q.id]]),
        ["Update promised", r.promised],
        ["On time", r.promised === "no" ? "N/A" : r.onTime],
        ["Told the decision", r.closure],
        ["Feedback", r.feedback],
        ...(outcome ? [["Stage", outcome]] : []),
      ].map(([k, v]) => (
        <div className="fact-item" key={k}>
          <small>{k}</small>
          <div>{v}</div>
        </div>
      ))}
    </div>
  );
  const card = (r: ExperienceReview, preview = false) => (
    <article className="review-card" key={r.id}>
      <div className="review-card-top">
        <strong>{r.coordinator || "Hiring team"}</strong>
        <Stars value={r.rating} />
      </div>
      <p className="review-meta">
        {r.company} · {r.role} · {r.period} {r.channel !== "Other" && " · " + r.channel}{" "}
        {r.agency && " · " + r.agency}
      </p>
      {r.linkedinUrl && (
        <a className="subtle-link" target="_blank" rel="noreferrer" href={r.linkedinUrl}>
          {r.linkedinUrl}
        </a>
      )}
      <span className="sample-pill">{r.isDemo ? "Fictional example" : "Self-reported"}</span>
      {hrFacts(r, r.outcome)}
      {r.companyHr && (
        <>
          <div className="review-card-top">
            <strong>
              {r.companyHr.coordinator || "Hiring team"} · HR at {r.company}
            </strong>
            <Stars value={r.companyHr.rating} />
          </div>
          {hrFacts(r.companyHr)}
        </>
      )}
      {!!r.rounds?.length && <RoundSummary rounds={r.rounds} />}
      {!preview && (
        <div className="actions">
          {r.mine ? (
            <>
              {btn("Edit", () => {
                const entry = [...processes, ...examples].find((x) => x.id === r.processId);
                if (entry) startReview(entry, r);
              })}
              {btn("Remove", () => {
                setProfile(null);
                setDeleteTarget({
                  kind: "review",
                  id: r.id,
                  demo: r.isDemo,
                  title: `your ${r.company} ratings`,
                });
              })}
            </>
          ) : (
            !r.isDemo &&
            btn("Report", () => {
              setProfile(null);
              setReporting(r);
              setReportReason("");
              setFormError("");
            })
          )}
        </div>
      )}
    </article>
  );
  const [targetTime, setTargetTime] = useState("");
  async function saveStats(x: Interview) {
    try {
      if (x.isDemo) persistExamples(examples.map((r) => (r.id === x.id ? x : r)));
      else {
        const result = await api<{ process: Interview }>("/api/processes/" + x.id, {
          method: "PATCH",
          body: JSON.stringify({
            timeLog: x.timeLog,
            source: x.source,
            interviewed: x.interviewed,
            offered: x.offered,
          }),
        });
        setProcesses((prev) => prev.map((r) => (r.id === x.id ? result.process : r)));
      }
      if (x.isDemo) track("demo_edited");
      else if (
        (x.timeLog?.length || 0) > (processes.find((r) => r.id === x.id)?.timeLog?.length || 0)
      )
        track("time_logged");
      notify("Analytics updated.");
    } catch (e) {
      notify((e as Error).message, true);
    }
  }
  const bar = (
    <>
      <style>{cover.theme + NAV_CSS}</style>
      <div dangerouslySetInnerHTML={{ __html: NAV_HTML }} />
    </>
  );
  if (view === "founder")
    return (
      <>
        {bar}
        <main className="page-body" style={{ maxWidth: 1160 }}>
          {loading ? (
            "Checking access…"
          ) : session.isModerator ? (
            <Founder />
          ) : session.signedIn ? (
            <p>Only the project moderator can open this dashboard.</p>
          ) : (
            <>
              <h1 className="page-heading">Founder dashboard</h1>
              <p>Sign in with the moderator account to view activity and private feedback.</p>
              <a className="button primary" target="_top" href="/signin?return_to=%2F%23founder">
                Sign in as moderator
              </a>
            </>
          )}
        </main>
      </>
    );
  if (view === "home")
    return (
      <>
        {bar}
        <div
          onClick={async (e) => {
            const b = e.target as HTMLElement;
            if (b.id !== "copyDraft") return;
            try {
              await navigator.clipboard.writeText(b.previousElementSibling?.textContent || "");
              track("draft_copied");
              b.textContent = "Copied!";
            } catch {
              b.textContent = "Select the message above to copy it";
            }
          }}
          dangerouslySetInnerHTML={{ __html: ownData ? coverWithoutExamples : cover.home }}
        />
      </>
    );
  return (
    <div className="app-shell">
      {bar}
      <datalist id="sources">{options(sources)}</datalist>
      <main className="main-shell" style={{ marginLeft: 0 }}>
        <div className="page-body" style={{ maxWidth: 1230 }}>
          <div className="actions" style={{ justifyContent: "flex-end", marginBottom: 18 }}>
            <a className="subtle-link" href="/#about">
              Why Loopback?
            </a>
            {session.isModerator && (
              <a className="button secondary" href="/#founder">
                Founder dashboard
              </a>
            )}
            {session.isModerator && btn("Reports", () => navigate("moderation"))}
            {session.signedIn ? (
              <>
                <span>{session.name}</span>
                <a target="_top" href="/signout?return_to=/">
                  Sign out
                </a>
              </>
            ) : (
              signin
            )}
          </div>
          {view === "journal" ? (
            <>
              <div className="heading-row voice-heading">
                <div className="heading-copy">
                  <h1>My applications</h1>
                  <p>Track conversations, follow up and share your experience.</p>
                  <button className="subtle-link" onClick={() => navigate("analytics")}>
                    View time &amp; portal conversions
                  </button>
                </div>
                <div className="actions">
                  {btn("Speak about an interview", () => setSpeaking(""), "primary")}
                  {btn("+ Add interview", () => openEditor())}
                </div>
              </div>
              {mode === "demo" ? (
                <div className="hero-banner">
                  <div className="hero-copy">
                    <div className="eyebrow">Example workspace</div>
                    <h2>Try a fictional interview.</h2>
                    <p>
                      Open a row to log an update or preview a review. Example edits stay in this
                      browser.
                    </p>
                    {session.signedIn ? btn("Start my journal", () => switchMode("real")) : signin}
                  </div>
                  <div className="hero-visual">
                    {["one", "two", "three"].map((n) => (
                      <div key={n} className={"orbit orbit-" + n}>
                        <span className={"orbit-node node-" + n} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                btn("Explore examples", () => switchMode("demo"), "ghost")
              )}
              {session.signedIn && mode === "real" && (
                <ResponseSharing
                  records={processes}
                  notify={notify}
                  onChange={(on) => {
                    track(on ? "responses_shared" : "responses_stopped");
                    api<CompanyFeed>("/api/companies").then(setCompanies, () => {});
                  }}
                />
              )}
              <CheckIns
                records={records}
                save={saveCheckIn}
                onGhosted={(process) => {
                  if (process.isDemo) notify("Examples can't be shared. Try it with a real entry.");
                  else startReview(process);
                }}
              />
              {session.signedIn && (
                <EmailImport
                  email={session.email}
                  records={processes}
                  notify={notify}
                  onAccepted={(changed, created) => {
                    // Imports always go to the real journal, so show it.
                    if (mode === "demo") switchMode("real");
                    setProcesses((prev) => {
                      const ids = new Set(changed.map((p) => p.id));
                      return [...changed, ...prev.filter((p) => !ids.has(p.id))];
                    });
                    track("email_import_" + (created ? "new" : "update"));
                  }}
                />
              )}
              <div className="metric-grid">
                {[
                  ["Applications", records.length],
                  ["Active", active.length],
                  ["Waiting on a reply", checkIns(records, dateAt()).length],
                  ["Reviews shared", myReviewCount],
                ].map(([name, n], i) => {
                  const Icon = [BriefcaseBusiness, Activity, Clock3, MessagesSquare][i];
                  return (
                    <div key={name} className="metric-card">
                      <div className="metric-icon">
                        <Icon size={18} />
                      </div>
                      <div className="metric-value">{n}</div>
                      <div className="metric-label">{name}</div>
                    </div>
                  );
                })}
              </div>
              <div className="workspace-grid">
                <section className="journal-panel">
                  <div className="panel-header">
                    <h2 className="panel-title">Interviews</h2>
                    <div className="tab-group">
                      {(["companies", "agencies", "table", "board"] as const).map((v) => (
                        <button
                          key={v}
                          className={"tab " + (v === layout ? "active" : "")}
                          aria-pressed={v === layout}
                          onClick={() => setLayout(v)}
                        >
                          {v === "companies" ? (
                            <Building2 />
                          ) : v === "agencies" ? (
                            <Users />
                          ) : v === "table" ? (
                            <List />
                          ) : (
                            <Columns3 />
                          )}
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="toolbar">
                    <label className="search-box">
                      <Search size={17} />
                      <input
                        placeholder="Search interviews"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                      />
                    </label>
                    <select
                      aria-label="Filter by stage"
                      className="filter-select"
                      value={stageFilter}
                      onChange={(e) => setStageFilter(e.target.value)}
                    >
                      {options(["All stages", ...STAGES])}
                    </select>
                  </div>
                  {!visibleRecords.length ? (
                    <div className="empty-state">
                      {loading ? "Loading…" : "No matching interviews."}
                    </div>
                  ) : layout === "companies" || layout === "agencies" ? (
                    <CompanyGroups
                      records={visibleRecords}
                      by={layout === "companies" ? "company" : "agency"}
                      open={detail}
                      badge={(x) => <StageBadge stage={x.stage} />}
                    />
                  ) : layout === "table" ? (
                    <div className="table-scroll">
                      <table className="interview-table">
                        <thead>
                          <tr>
                            {["Company & role", "Stage", "Coordinator", "Next update"].map((x) => (
                              <th key={x}>{x}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {visibleRecords.map((x, i) => (
                            <tr key={x.id} onClick={() => detail(x)}>
                              <td>
                                <button className="company-cell">
                                  <span className={"company-logo tone-" + (i % 6)}>
                                    {initials(x.company)}
                                  </span>
                                  <span>
                                    <span className="company-name">{x.company}</span>
                                    <span className="role-text">{x.role}</span>
                                  </span>
                                </button>
                              </td>
                              <td>
                                <StageBadge stage={x.stage} />
                                {x.result && <div>{x.result}</div>}
                                {!!x.rounds?.length && (
                                  <small>
                                    {x.rounds.length} rounds · ~{estimate(x)}m
                                  </small>
                                )}
                              </td>
                              <td>{x.coordinator || "—"}</td>
                              <td className={due.includes(x) ? "overdue" : ""}>
                                {x.nextUpdate && !CLOSED_STAGES.includes(x.stage)
                                  ? prettyDate(x.nextUpdate)
                                  : "—"}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="board-grid">
                      {STAGES.map(
                        (s) =>
                          visibleRecords.some((x) => x.stage === s) && (
                            <section key={s} className="board-column">
                              <StageBadge stage={s} />
                              {visibleRecords
                                .filter((x) => x.stage === s)
                                .map((x) => (
                                  <button
                                    className="board-card"
                                    key={x.id}
                                    onClick={() => detail(x)}
                                  >
                                    {x.company} · {x.role}
                                  </button>
                                ))}
                            </section>
                          ),
                      )}
                    </div>
                  )}
                  <div className="actions">
                    {btn("Export CSV", () => downloadCsv())}
                    {btn("CSV template", () => downloadCsv(true))}
                    {session.signedIn && btn("Import CSV", () => importRef.current?.click())}
                    <input
                      hidden
                      type="file"
                      accept=".csv"
                      ref={importRef}
                      onChange={(e) => {
                        if (e.target.files?.[0]) void importCsv(e.target.files[0]);
                      }}
                    />
                  </div>
                </section>
                <aside className="side-stack">
                  <div className="next-panel">
                    <h2 className="panel-title">Next updates</h2>
                    {nextUpdates.length
                      ? nextUpdates.map((x) => (
                          <button className="next-item" key={x.id} onClick={() => detail(x)}>
                            <b className="next-company">{x.company}</b>
                            <span className="next-date">{dueText(x.nextUpdate)}</span>
                          </button>
                        ))
                      : "No updates scheduled."}
                  </div>
                  <div className="contribute-card">
                    <a className="subtle-link" href="/managers#prep">
                      Prepare for a manager interview
                    </a>
                    <h3>How did it go?</h3>
                    <p>Help another candidate know what to expect.</p>
                    {btn("Write a review", contribute)}
                  </div>
                </aside>
              </div>
            </>
          ) : view === "analytics" ? (
            <>
              <Analytics
                initial={targetTime}
                demo={mode === "demo"}
                records={records}
                save={saveStats}
              />
              {btn("Add interview", () => openEditor())}
            </>
          ) : view === "community" ? (
            <>
              {!recruiterRoute && (
                <div className="heading-row">
                  <div>
                    <div className="eyebrow">Before joining · Candidate experiences</div>
                    <h1 className="page-heading">Do they follow up?</h1>
                    <p>Check response times and feedback before investing hours in interviews.</p>
                  </div>
                  {btn("Share an interview", contribute, "primary")}
                </div>
              )}
              {!loading && !session.signedIn && !recruiterRoute && (
                <div className="access-note">
                  Ratings and scores are open to everyone. Sign up free to read every candidate
                  review.{" "}
                  <a href="/signin?return_to=%2F%23community" target="_top">
                    Sign up with Google
                  </a>
                </div>
              )}
              {loading ? (
                "Loading reviews…"
              ) : (
                <Directory
                  key={String(unlocked)}
                  // Real reviews are open to everyone (text needs sign-in); examples fill in until there are any.
                  data={reviewsDemo ? exampleReviews : reviews}
                  demo={reviewsDemo}
                  // Real company scores are open to everyone; examples fill in until there are any.
                  companies={companiesDemo ? exampleCompanies : companies.companies}
                  responses={companiesDemo ? makeExampleResponses() : companies.responses}
                  companiesDemo={companiesDemo}
                  companyMinimum={companies.minimum}
                  open={(title, items) => setProfile({ title, items })}
                  route={recruiterRoute}
                  renderReview={(r) => card(r)}
                  contribute={contribute}
                  own={
                    ownData
                      ? (search, tab) =>
                          tab === "Company" ? (
                            <OwnWaits
                              records={processes}
                              today={dateAt()}
                              q={search}
                              save={saveOwn}
                            />
                          ) : (
                            <OwnContacts
                              key={tab}
                              records={processes}
                              kind={
                                tab === "HR agency"
                                  ? "agency"
                                  : tab === "Interviewer"
                                    ? "interviewer"
                                    : "hr"
                              }
                              q={search}
                            />
                          )
                      : null
                  }
                />
              )}
            </>
          ) : view === "about" ? (
            <>
              <section className="about-hero">
                <div className="eyebrow">An independent project by Prakhar Nema</div>
                <h1>What happens after the interview?</h1>
                <p>
                  A candidate can spend hours preparing, meet a team and still never hear how the
                  process ended. Loopback gives candidates a record of the commitments made along
                  the way.
                </p>
              </section>
              <div className="about-grid">
                {[
                  [
                    "Track it privately",
                    "Log interviews from any source, including WhatsApp, referrals and job portals. Keep notes and follow-up dates in one place.",
                  ],
                  [
                    "Share on your terms",
                    "Rate a process you went through. Communication is rated separately from the hiring outcome, and your own words stay private.",
                  ],
                  [
                    "Test the idea",
                    "A pilot with a job portal could measure how often candidates return, how many choose to contribute and whether reports help others decide where to interview.",
                  ],
                ].map(([a, b]) => (
                  <section className="about-card" key={a}>
                    <h2>{a}</h2>
                    <p>{b}</p>
                  </section>
                ))}
              </div>
              {btn("Explore the tracker", () => navigate("journal"), "primary")}
            </>
          ) : (
            <>
              <h1>Reported reviews</h1>
              {!reports.length && "No pending reports."}
              {reports.map((r) => (
                <section key={r.id}>
                  {r.review && card(r.review, true)}
                  <p>{r.reason}</p>
                  {btn("Dismiss", () => moderate(r.id, "dismiss"))}
                  {btn("Hide review", () => moderate(r.id, "hide"))}
                </section>
              ))}
            </>
          )}
        </div>
      </main>
      {editor && (
        <Modal
          wide
          title={editingExisting ? "Edit interview" : "Add interview"}
          onClose={() => setEditor(null)}
        >
          {!session.signedIn && !editor.isDemo ? (
            <>
              <p>Sign in to save an interview in your private journal.</p>
              {signin}
            </>
          ) : (
            <form onSubmit={saveInterview}>
              {voice && (
                <VoiceFilled
                  key={voice.target}
                  entry={editor}
                  details={voice.details}
                  transcript={voice.transcript}
                  options={voice.options}
                  target={voice.target}
                  onTarget={(id) => fillFrom(voice.details, voice.transcript, voice.options, id)}
                  onChange={setEditor}
                  onRedo={() => {
                    setEditor(null);
                    setSpeaking(voice.target);
                  }}
                />
              )}
              <Entry p={editor} set={setEditor} />
              {err}
              <button disabled={busy} className="button primary">
                {afterSave ? "Save privately and review" : "Save interview"}
              </button>
            </form>
          )}
        </Modal>
      )}
      {speaking !== null && (
        <Modal title="Tell us how it went" onClose={() => setSpeaking(null)}>
          {session.signedIn ? (
            <VoiceNote onFilled={voiceFilled} />
          ) : (
            <>
              <p>
                Speak for a minute and Loopback fills in the interview for you. Sign in so it can be
                saved in your private journal.
              </p>
              {signin}
            </>
          )}
        </Modal>
      )}
      {nudge && nudges && (
        <Modal
          key={"nudge-" + nudge.id}
          title={"How was your interview with " + nudge.company + "?"}
          subtitle={
            nudge.role +
            (nudges.ids.length > 1 ? ` · ${nudges.at + 1} of ${nudges.ids.length} to review` : "")
          }
          onClose={() => setNudges(null)}
        >
          <InterviewNudge
            process={nudge}
            last={nudges.at + 1 === nudges.ids.length}
            save={async (changes) => {
              const { process } = await api<{ process: Interview }>(`/api/processes/${nudge.id}`, {
                method: "PATCH",
                body: JSON.stringify(changes),
              });
              setProcesses((prev) => prev.map((p) => (p.id === process.id ? process : p)));
              track("nudge_saved");
              notify("Saved to your private tracker.");
              return process;
            }}
            onReview={(process) => {
              setNudges(null);
              startReview(process);
            }}
            onNext={nextNudge}
            onVoice={() => {
              setNudges(null);
              setSpeaking(nudge.id);
            }}
            onLater={() => silenceNudge(nudge.id, askLater(dateAt()))}
            onNever={() => silenceNudge(nudge.id, "never")}
          />
        </Modal>
      )}
      {selected && (
        <Modal
          title={selected.company}
          subtitle={selected.role + " · " + selected.stage}
          onClose={() => setSelectedId(null)}
        >
          <p>
            {[
              selected.coordinator && "HR: " + selected.coordinator,
              selected.agency && "Agency: " + selected.agency,
              selected.source || selected.channel,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {!CLOSED_STAGES.includes(selected.stage) && (
            <p>Next update {selected.nextUpdate ? prettyDate(selected.nextUpdate) : "not set"}</p>
          )}
          <a className="subtle-link" href={"/managers?q=" + encodeURIComponent(selected.company)}>
            Look up managers at {selected.company}
          </a>
          {(!!selected.hrRating ||
            (selected.quality && selected.quality !== "Not recorded") ||
            estimate(selected) > 0) && (
            <div className="sum8">
              HR · {selected.hrRating ? selected.hrRating + "/5" : "Unrated"} ·{" "}
              {selected.quality || "Feedback not recorded"} · {selected.result || selected.stage}
              <br />~{estimate(selected)} minutes in this entry
              {selected.elapsedDays ? " · " + selected.elapsedDays + " days elapsed" : ""}
            </div>
          )}
          <RoundSummary privateView rounds={selected.rounds || []} />
          {selected.notes && <div className="note-box">Private notes · {selected.notes}</div>}
          <h3>Timeline</h3>
          <Scale steps={stepsFor(selected)} />
          <details className="timeline-details">
            <summary>Every entry ({selected.events.length})</summary>
            {selected.events.map((ev) => (
              <div key={ev.id} className="fix8">
                <p>
                  {prettyDate(ev.date)} · <b>{ev.title}</b> {ev.detail}
                </p>
                {!selected.isDemo && ev.detail.startsWith("Imported from an email") && (
                  <FixStep process={selected} event={ev} save={saveOwn} />
                )}
              </div>
            ))}
          </details>
          <div className="actions">
            {btn("Log time", () => {
              setTargetTime(selected.id);
              navigate("analytics");
            })}
            {btn("Log update", () => setShowUpdate(!showUpdate))}
            {!selected.isDemo &&
              btn("Voice note", () => {
                setSpeaking(selected.id);
                setSelectedId(null);
              })}
            {btn("Edit", () => openEditor(selected))}
            {btn("Review", () => startReview(selected), "primary")}
            {btn(
              "Delete",
              () => {
                setSelectedId(null);
                setDeleteTarget({
                  kind: "interview",
                  demo: !!selected.isDemo,
                  id: selected.id,
                  title: selected.company,
                });
              },
              "ghost",
            )}
          </div>
          {showUpdate && (
            <form onSubmit={addUpdate}>
              {(["title", "detail", "date", "nextUpdate"] as const).map((k) => (
                <Field key={k} label={k === "nextUpdate" ? "Next update" : k}>
                  <input
                    className="input"
                    required={k === "date" || k === "title"}
                    type={k === "date" || k === "nextUpdate" ? "date" : "text"}
                    value={newUpdate[k]}
                    onChange={(e) => setNewUpdate({ ...newUpdate, [k]: e.target.value })}
                  />
                </Field>
              ))}
              <Field label="Who sent it">
                <select
                  className="input"
                  value={newUpdate.from}
                  onChange={(e) =>
                    setNewUpdate({ ...newUpdate, from: e.target.value as typeof newUpdate.from })
                  }
                >
                  <option value="">Not sure, or nobody</option>
                  <option value="automated">An automated message (ATS)</option>
                  <option value="person">A person</option>
                </select>
              </Field>
              {err}
              <button className="button primary" disabled={busy}>
                Save update
              </button>
            </form>
          )}
        </Modal>
      )}
      {chooseReview && (
        <Modal
          title="Choose an interview"
          onClose={() => setChooseReview(false)}
          subtitle={
            mode === "demo"
              ? "Example reviews stay in this browser. Start your journal to share a real experience."
              : "Choose a past or current interview. You’ll preview the review before sharing."
          }
        >
          {loading ? (
            <p>Loading your interviews…</p>
          ) : !session.signedIn && mode === "real" ? (
            <a className="button primary" target="_top" href="/signin?return_to=%2F%23review">
              Sign in to share an interview
            </a>
          ) : (
            <>
              {records.map((x) => (
                <button className="next-item" key={x.id} onClick={() => startReview(x)}>
                  {x.company} · {x.role}
                </button>
              ))}
              {btn("Add an interview & rate each round", () => {
                setChooseReview(false);
                openEditor(undefined, true);
              })}
            </>
          )}
        </Modal>
      )}
      {p && (
        <Modal
          key={reviewStep}
          title={reviewStep === "write" ? "Rate this process" : "What others will see"}
          subtitle={p.company + " · " + (p.isDemo ? "Example only" : "Only ratings are shared")}
          onClose={() => setReviewing(null)}
        >
          {reviewStep === "write" ? (
            <form onSubmit={previewReview}>
              <Field full label="What happened? (private, only you can read this)">
                <textarea
                  className="textarea"
                  maxLength={10000}
                  value={account}
                  onChange={(e) => setAccount(e.target.value)}
                />
              </Field>
              {!p.isDemo && (
                <div className="actions">
                  <button
                    type="button"
                    className="button secondary"
                    disabled={suggesting || account.trim().length < 15}
                    onClick={() => void suggest()}
                  >
                    {suggesting ? "Working out ratings…" : "Work out ratings from this"}
                  </button>
                </div>
              )}
              <p role="status">
                {suggested ||
                  "Others see only the ratings below, never your words. Your words are read once to suggest ratings if you press the button, and saved in this entry's private notes."}
              </p>
              <h3>{p.coordinator ? `HR: ${p.coordinator}` : "HR and recruiter"}</h3>
              <HrRatings
                value={draft}
                onChange={(changes) => setDraft((d) => ({ ...d, ...changes }) as Draft)}
              />
              {agencyHr && (
                <>
                  <h3>HR at {p.company}</h3>
                  <label className="privacy-note">
                    <input
                      type="checkbox"
                      checked={!!draft.companyHr}
                      onChange={(e) =>
                        setDraft((d) => ({ ...d, companyHr: e.target.checked ? EMPTY_HR : null }))
                      }
                    />{" "}
                    Rate {p.company}&apos;s own HR too. The rating above counts only for{" "}
                    {p.coordinator || "the recruiter"} and {p.agency}.
                  </label>
                  {draft.companyHr && (
                    <>
                      <Field full label="Their name (optional, shown publicly)">
                        <input
                          className="input"
                          maxLength={160}
                          value={draft.companyHr.coordinator}
                          onChange={(e) => editCompanyHr({ coordinator: e.target.value })}
                        />
                      </Field>
                      <HrRatings
                        value={draft.companyHr}
                        onChange={(changes) => editCompanyHr(changes as Partial<HrPart>)}
                      />
                    </>
                  )}
                </>
              )}
              {!!reviewRounds.length && (
                <>
                  <h3>Interviewers</h3>
                  <label className="privacy-note">
                    <input
                      type="checkbox"
                      checked={shareRounds}
                      onChange={(e) => includeRounds(e.target.checked)}
                    />{" "}
                    Share interviewer names and ratings too. Leave off to rate HR only. Anyone you
                    don&apos;t rate is left out.
                  </label>
                  {!!reviewing?.existing?.rounds?.length && !shareRounds && (
                    <p>Leaving this off removes the interviewer ratings you shared before.</p>
                  )}
                  {shareRounds && (
                    <InterviewerRatings rounds={reviewRounds} onChange={setReviewRounds} />
                  )}
                </>
              )}
              {err}
              <button className="button primary" disabled={suggesting}>
                Preview
              </button>
            </form>
          ) : (
            <>
              {card(
                {
                  ...draft,
                  // Required selects guarantee answers before the preview is shown.
                  promised: draft.promised || "no",
                  onTime:
                    draft.promised === "no" ? "not-applicable" : draft.onTime || "not-applicable",
                  rating: overall,
                  companyHr: companyHr || undefined,
                  rounds: shareRounds ? ratedRounds(withScores(reviewRounds)) : [],
                  company: p.company,
                  coordinator: p.coordinator,
                  linkedinUrl: p.linkedinUrl,
                  role: p.role,
                  agency: p.agency,
                  channel: p.channel,
                  outcome: p.stage,
                  id: "preview",
                  processId: p.id,
                  isDemo: !!p.isDemo,
                  createdAt: "",
                  evidence: "Self-reported",
                },
                true,
              )}
              <label className="privacy-note">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                />
                {p.isDemo
                  ? "Save this example only in this browser."
                  : "I approve publishing these ratings. Anyone can see them, with the names of the people in them. My name and my words are left out, but the people I rate may work out that it was me."}
              </label>
              {err}
              {btn("Back", () => {
                setConsent(false);
                setReviewStep("write");
              })}
              <button
                disabled={!consent || busy}
                className="button primary"
                onClick={publishReview}
              >
                {p.isDemo ? "Save example" : "Publish ratings"}
              </button>
            </>
          )}
        </Modal>
      )}
      {profile && (
        <Modal wide title={profile.title} onClose={() => setProfile(null)}>
          {profileReviews.map((r) => card(r))}
          {!profileReviews.length && (
            <div className="access-note">No ratings to show here yet.</div>
          )}
        </Modal>
      )}
      {reporting && (
        <Modal title="Report experience" onClose={() => setReporting(null)}>
          {session.signedIn ? (
            <form onSubmit={reportReview}>
              <Field label="Reason for report">
                <textarea
                  className="textarea"
                  required
                  minLength={10}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                />
              </Field>
              {err}
              <button disabled={busy} className="button primary">
                Submit report
              </button>
            </form>
          ) : (
            signin
          )}
        </Modal>
      )}
      {deleteTarget && (
        <Modal title={"Delete " + deleteTarget.title + "?"} onClose={() => setDeleteTarget(null)}>
          <p>
            This permanently removes the {deleteTarget.kind}
            {deleteTarget.kind === "interview" ? " and its associated review" : ""}.
          </p>
          {err}
          {btn("Confirm deletion", removeTarget, "danger")}
        </Modal>
      )}
      {toast && (
        <div role="status" className="toast">
          {toast.text}
        </div>
      )}
    </div>
  );
}
