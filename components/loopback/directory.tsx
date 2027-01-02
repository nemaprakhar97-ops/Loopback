import { Fragment, useState, type ReactNode } from "react";
import { ArrowLeft, ThumbsDown, ThumbsUp } from "lucide-react";
import type { ExperienceReview as Review } from "@/lib/types";
import { NAMED_MIN, type CompanyStats } from "@/lib/levels";
import {
  profileHash,
  recruiterProfiles,
  shares,
  type Meter,
  type RecruiterKind,
  type RecruiterProfile,
  type Sentiment,
} from "@/lib/recruiters";
import { PERSON_QUESTIONS, type PersonQuestion } from "@/lib/ratings";
import { responseKey, type CompanyResponses } from "@/lib/response-times";
import ResponseBars from "./response-bars";

type Tab = "Individual" | "HR agency" | "Company" | "Interviewer";
type Item = {
  name: string;
  context: string;
  reviews: Review[];
  scores: number[];
  conduct: string[];
  hours: string[];
  answers: Record<PersonQuestion, boolean[]>;
};
const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
const plural = (n: number, one: string, many = one + "s") => n + " " + (n === 1 ? one : many);
const kindOf = (tab: Tab): RecruiterKind => (tab === "HR agency" ? "agency" : "individual");

/** Interviewer profiles: first rating per interviewer per review, grouped by company. */
const fromReviews = (minimum: number) =>
  minimum > 1 ? `once ${minimum} different people have shared a review` : "from the first review";
const NAMES_APPEAR =
  NAMED_MIN > 1
    ? `A person's name appears once ${NAMED_MIN} different people have reviewed them.`
    : "Each review is one person's own account, so read it as one side of the story.";

function interviewers(data: Review[]) {
  const map = new Map<string, Item>();
  for (const r of data)
    for (const round of r.rounds || [])
      for (const p of round.people) {
        if (!p.name) continue;
        const key = norm(p.name) + "|" + norm(r.company);
        const item = map.get(key) || {
          name: p.name,
          context: r.company,
          reviews: [],
          scores: [],
          conduct: [],
          hours: [],
          answers: { prepared: [], relevant: [], engaged: [] },
        };
        if (item.reviews.some((x) => x.id === r.id)) continue;
        item.reviews.push(r);
        if (p.rating) item.scores.push(p.rating);
        if (p.conduct && p.conduct !== "Not recorded") item.conduct.push(p.conduct);
        if (p.balance && p.balance !== "Not discussed") item.hours.push(p.balance);
        for (const q of PERSON_QUESTIONS) if (p[q.id]) item.answers[q.id].push(p[q.id] === "Yes");
        map.set(key, item);
      }
  return [...map.entries()];
}

function meter(label: string, values: boolean[]) {
  const n = values.length,
    yes = values.filter(Boolean).length,
    pct = n ? Math.round((100 * yes) / n) : 0;
  return (
    <div className="meter8">
      <span>{label}</span>
      <b>{n ? yes + "/" + n + " · " + pct + "%" : "No data"}</b>
      <div>
        <i style={{ width: pct + "%" }} />
      </div>
    </div>
  );
}
const percent = (value: number | null) =>
  value == null ? "No data" : Math.round(value * 100) + "%";
function rateMeter(label: string, value: number | null, invert = false) {
  const pct = value == null ? 0 : Math.round(value * 100);
  return (
    <div className={"meter8" + (invert ? " meter8-invert" : "")}>
      <span>{label}</span>
      <b>{percent(value)}</b>
      <div>
        <i style={{ width: pct + "%" }} />
      </div>
    </div>
  );
}

/** Big positive / negative split, the first thing a candidate reads on a card. */
function Score({ sentiment, large = false }: { sentiment: Sentiment; large?: boolean }) {
  const s = shares(sentiment);
  if (!sentiment.total)
    return <div className={"score8 score8-empty" + (large ? " score8-large" : "")}>No ratings</div>;
  const tone = s.positive >= 60 ? "good" : s.negative >= 50 ? "bad" : "mixed";
  return (
    <div className={"score8 score8-" + tone + (large ? " score8-large" : "")}>
      <div className="score8-top">
        <strong>{s.positive}%</strong>
        <span>positive</span>
      </div>
      <div
        className="split8"
        role="img"
        aria-label={`${s.positive}% positive, ${s.mixed}% mixed, ${s.negative}% negative, from ${plural(sentiment.total, "rating")}`}
      >
        <i className="split8-yes" style={{ width: s.positive + "%" }} />
        <i className="split8-mid" style={{ width: s.mixed + "%" }} />
        <i className="split8-no" style={{ width: s.negative + "%" }} />
      </div>
      <div className="score8-legend">
        <span className="yes">{s.positive}% positive</span>
        {s.mixed > 0 && <span className="mid">{s.mixed}% mixed</span>}
        <span className="no">{s.negative}% negative</span>
      </div>
    </div>
  );
}

/** One yes/no question, shown as thumbs up against thumbs down. */
function YesNo({ m, explain = false }: { m: Meter; explain?: boolean }) {
  const n = m.yes + m.no;
  const pct = n ? Math.round((m.yes * 100) / n) : 0;
  return (
    <div className={"yesno8" + (n ? "" : " yesno8-empty")} title={m.question}>
      <div className="yesno8-head">
        <span>{m.label}</span>
        {n ? (
          <b aria-label={`${m.yes} yes, ${m.no} no`}>
            <ThumbsUp aria-hidden size={14} /> {m.yes}
            <ThumbsDown aria-hidden size={14} /> {m.no}
          </b>
        ) : (
          <b>No answers yet</b>
        )}
      </div>
      <div className="yesno8-bar" aria-hidden>
        {n > 0 && (
          <>
            <i className="split8-yes" style={{ width: pct + "%" }} />
            <i className="split8-no" style={{ width: 100 - pct + "%" }} />
          </>
        )}
      </div>
      {explain && <small>{m.question}</small>}
    </div>
  );
}

function track(kind: RecruiterKind, demo: boolean) {
  if (demo) return;
  window.dispatchEvent(
    new CustomEvent("loopback-action", {
      detail: kind === "agency" ? "agency_opened" : "individual_opened",
    }),
  );
}

function RecruiterCard({ p, demo }: { p: RecruiterProfile; demo: boolean }) {
  const href = profileHash(p.kind, p.key);
  const n = p.reviews.length;
  return (
    <article className="rc8">
      <small>
        {demo ? "Fictional · " : ""}
        {plural(n, "review")}
        {n < 5 ? " · Small sample" : ""}
      </small>
      <h2>
        <a href={href} onClick={() => track(p.kind, demo)}>
          {p.name}
        </a>
      </h2>
      <p>{p.context}</p>
      <Score sentiment={p.sentiment} />
      <div className="yesno8-list">
        {p.meters.map((m) => (
          <YesNo key={m.id} m={m} />
        ))}
      </div>
      <a className="button secondary" href={href} onClick={() => track(p.kind, demo)}>
        See all ratings
      </a>
    </article>
  );
}

function RecruiterDetail({
  route,
  data,
  demo,
  renderReview,
  contribute,
}: {
  route: { kind: RecruiterKind; key: string };
  data: Review[];
  demo: boolean;
  renderReview: (r: Review) => ReactNode;
  contribute: () => void;
}) {
  const p = recruiterProfiles(data, route.kind).find((x) => x.key === route.key);
  const back = (
    <a className="back8" href="#community">
      <ArrowLeft aria-hidden size={16} /> All recruiters and agencies
    </a>
  );
  if (!p)
    return (
      <div className="detail8">
        {back}
        <h1 className="page-heading">Profile not available</h1>
        <div className="access-note">
          This profile has no shared reviews yet
          {NAMED_MIN > 1 &&
            `, or fewer than ${NAMED_MIN} different people have reviewed this person`}
          . Been through their process?{" "}
          <button className="button primary" onClick={contribute}>
            Share an interview
          </button>
        </div>
      </div>
    );
  const n = p.reviews.length;
  const people = p.kind === "agency" ? recruiterProfiles(p.reviews, "individual") : [];
  return (
    <div className="detail8">
      {back}
      <div className="eyebrow">
        {demo ? "Fictional example · " : ""}
        {p.kind === "agency" ? "HR agency" : "Individual recruiter"}
      </div>
      <h1 className="page-heading">{p.name}</h1>
      <p className="detail8-sub">
        {p.context} · {plural(n, "candidate review")}
        {n < 5 ? " · Small sample, so be careful drawing conclusions" : ""}
      </p>
      <section className="detail8-summary" aria-label="Summary">
        <Score sentiment={p.sentiment} large />
        <div className="yesno8-list">
          {p.meters.map((m) => (
            <YesNo key={m.id} m={m} explain />
          ))}
        </div>
      </section>
      <p className="detail8-note">
        4–5 stars count as positive, 3 as mixed and 1–2 as negative. Each meter counts only the
        reviews where its question applied. Ratings are self-reported and anonymous to readers. What
        candidates wrote stays private.
      </p>
      {people.length > 0 && (
        <section className="detail8-people">
          <h2>Recruiters at this agency</h2>
          <div>
            {people.map((x) => (
              <a key={x.key} href={profileHash("individual", x.key)}>
                {x.name} · {shares(x.sentiment).positive}% positive
              </a>
            ))}
          </div>
        </section>
      )}
      <h2 className="detail8-h2">Each candidate&apos;s ratings</h2>
      {p.reviews.map((r) => renderReview(r))}
    </div>
  );
}

/** A full bar stands for at least this many days, so a short wait looks short. */
const BAR_DAYS = 90;

function Companies({
  list,
  responses,
  demo,
  q,
  minimum,
  openCompany,
}: {
  list: CompanyStats[];
  responses: CompanyResponses[];
  demo: boolean;
  q: string;
  minimum: number;
  openCompany: (company: string) => void;
}) {
  // One card per company: response times from trackers, review scores, or both.
  const cards = new Map<
    string,
    { company: string; stats?: CompanyStats; times?: CompanyResponses }
  >();
  for (const times of responses) cards.set(times.key, { company: times.company, times });
  for (const stats of list) {
    const key = responseKey(stats.company);
    cards.set(key, { company: stats.company, ...cards.get(key), stats });
  }
  const shown = [...cards.values()].filter((c) => norm(c.company).includes(norm(q)));
  const scale = Math.max(
    BAR_DAYS,
    ...responses.flatMap((r) => [r.ats?.days ?? 0, r.person?.days ?? 0]),
  );
  return (
    <>
      <div className="profiles8">
        {shown.map(({ company, stats, times }) => {
          const smallest = Math.min(stats?.contributors ?? 5, times?.candidates ?? 5);
          return (
            <article key={company}>
              <small>
                {demo ? "Fictional · " : ""}
                {[
                  times && plural(times.candidates, "candidate") + " tracked",
                  stats &&
                    `${plural(stats.reviews, "review")} from ${plural(stats.contributors, "person", "people")}`,
                  smallest < 5 && "Small sample",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </small>
              <h2>
                {stats ? (
                  <button onClick={() => openCompany(stats.company)}>{company}</button>
                ) : (
                  company
                )}
              </h2>
              {times && <ResponseBars data={times} scale={scale} />}
              {stats && (
                <>
                  <p>Review score · {stats.rating.toFixed(1)} / 5</p>
                  {rateMeter("Ended in silence", stats.silenceRate, true)}
                  {rateMeter("Told the decision", stats.decisionRate)}
                  {rateMeter("Updates on time", stats.onTimeRate)}
                  {rateMeter("Feedback given", stats.feedbackRate)}
                  <button className="button secondary" onClick={() => openCompany(stats.company)}>
                    See all ratings
                  </button>
                </>
              )}
            </article>
          );
        })}
      </div>
      {!shown.length && (
        <div className="access-note">
          {q ? "No company matches yet." : "No company has response times or review scores yet."}{" "}
          Response times appear as soon as one candidate shares theirs, and review scores{" "}
          {fromReviews(minimum)}.
        </div>
      )}
    </>
  );
}

function Interviewers({
  data,
  q,
  demo,
  open,
}: {
  data: Review[];
  q: string;
  demo: boolean;
  open: (title: string, items: Review[]) => void;
}) {
  const people = interviewers(data).filter(([, p]) =>
    norm([p.name, p.context].join(" ")).includes(norm(q)),
  );
  return (
    <>
      <div className="profiles8">
        {people.map(([key, p]) => {
          const total = p.scores.length,
            pos = p.scores.filter((n) => n >= 4).length,
            neg = p.scores.filter((n) => n <= 2).length;
          const show = () => {
            if (!demo)
              window.dispatchEvent(
                new CustomEvent("loopback-action", { detail: "interviewer_opened" }),
              );
            open(p.name, p.reviews);
          };
          return (
            <article key={key}>
              <small>
                {demo ? "Fictional · " : ""}
                {plural(p.reviews.length, "review")}
                {p.reviews.length < 5 ? " · Small sample" : ""}
              </small>
              <h2>
                <button onClick={show}>{p.name}</button>
              </h2>
              <p>{p.context}</p>
              <div className="vote8">
                {total ? (
                  <>
                    <b>{Math.round((pos * 100) / total)}% positive</b>
                    <b>{Math.round((neg * 100) / total)}% negative</b>
                    {pos + neg < total && (
                      <span>{Math.round(((total - pos - neg) * 100) / total)}% mixed</span>
                    )}
                  </>
                ) : (
                  "No ratings yet"
                )}
              </div>
              {meter(
                "Respectful",
                p.conduct.map((c) => c === "Respectful"),
              )}
              {PERSON_QUESTIONS.map((q) => (
                <Fragment key={q.id}>{meter(q.label, p.answers[q.id])}</Fragment>
              ))}
              {meter(
                "Clear or flexible hours",
                p.hours.map((c) => ["Clear boundaries", "Flexible hours"].includes(c)),
              )}
              {meter(
                "Would rate 4 or 5",
                p.scores.map((n) => n >= 4),
              )}
              <button className="button secondary" onClick={show}>
                See all ratings
              </button>
            </article>
          );
        })}
      </div>
      {!people.length && (
        <div className="access-note">
          {q
            ? "No matching interviewers. Try another name or company."
            : "No shared interviewer profiles yet."}
        </div>
      )}
    </>
  );
}

export default function Directory({
  data,
  open,
  demo,
  companies,
  responses,
  companiesDemo,
  companyMinimum,
  route,
  renderReview,
  contribute,
  own,
}: {
  data: Review[];
  open: (title: string, items: Review[]) => void;
  demo: boolean;
  companies: CompanyStats[];
  responses: CompanyResponses[];
  companiesDemo: boolean;
  companyMinimum: number;
  /** Set when the URL names one recruiter or agency: shows its detail page. */
  route: { kind: RecruiterKind; key: string } | null;
  renderReview: (r: Review) => ReactNode;
  contribute: () => void;
  /** The signed-in user's own applications, shown only to them. Null without any. */
  own: ((search: string, tab: Tab) => ReactNode) | null;
}) {
  const [type, choose] = useState<Tab>(
      route?.kind === "agency"
        ? "HR agency"
        : // Real company numbers come before fictional recruiter examples.
          !route && ((demo && !companiesDemo) || (own && !data.length))
          ? "Company"
          : "Individual",
    ),
    [q, query] = useState("");
  if (route)
    return (
      <div className="dir8">
        <RecruiterDetail
          route={route}
          data={data}
          demo={demo}
          renderReview={renderReview}
          contribute={contribute}
        />
      </div>
    );
  const hiddenCount = demo ? 0 : data.filter((r) => r.namesHidden && !r.mine).length;
  const openCompany = (company: string) =>
    open(
      company,
      data.filter((r) => norm(r.company) === norm(company)),
    );
  const recruiterTab = type === "Individual" || type === "HR agency";
  const profiles = recruiterTab
    ? recruiterProfiles(data, kindOf(type)).filter((p) =>
        norm(
          [
            p.name,
            p.context,
            ...p.reviews.map((r) => [r.company, r.coordinator, r.linkedinUrl, r.agency].join(" ")),
          ].join(" "),
        ).includes(norm(q)),
      )
    : [];
  const pick = (t: Tab) => {
    choose(t);
    query("");
  };
  return (
    <div className="dir8">
      <div className="dirHead">
        <div className="seg8" role="group" aria-label="Show reviews of">
          {(["Individual", "HR agency", "Company"] as Tab[]).map((t) => (
            <button type="button" key={t} aria-pressed={type === t} onClick={() => pick(t)}>
              {t}
            </button>
          ))}
        </div>
        <input
          aria-label="Search profiles"
          className="input"
          placeholder={
            type === "Company"
              ? "Company name"
              : type === "Interviewer"
                ? "Interviewer or company"
                : "Name, agency, company or LinkedIn URL"
          }
          value={q}
          onChange={(e) => query(e.target.value)}
          onBlur={() => {
            if (q.trim() && !demo)
              window.dispatchEvent(
                new CustomEvent("loopback-action", { detail: "recruiter_search" }),
              );
          }}
        />
      </div>
      <div className="more8" role="group" aria-label="Other views">
        <span>Also see</span>
        <button
          type="button"
          aria-pressed={type === "Interviewer"}
          onClick={() => pick("Interviewer")}
        >
          Interviewers
        </button>
      </div>
      {type === "Company" ? (
        <>
          <p>
            {companiesDemo ? "Fictional examples only · " : "Open to everyone · "}How long companies
            take to answer, measured from candidates&apos; own trackers, and how they treat
            candidates, from self-reported reviews.
          </p>
          <p className="resp8-note">
            <b>ATS rejection</b> is the wait from applying to an automatic rejection. A slow one is
            the company&apos;s system, not its recruiters. <b>HR communication</b> is the wait until
            a person first wrote. Shorter bars are better. Review scores appear{" "}
            {fromReviews(companyMinimum)}. An agency recruiter&apos;s rating never counts towards
            the company they hire for.
          </p>
          {own?.(q, type)}
          {own && <h2 className="own8-next">From all candidates</h2>}
          <Companies
            list={companies}
            responses={responses}
            demo={companiesDemo}
            q={q}
            minimum={companyMinimum}
            openCompany={openCompany}
          />
        </>
      ) : type === "Interviewer" ? (
        <>
          <p>
            {demo ? "Fictional examples only · " : "Self-reported experiences · "}First rating per
            interviewer per review, grouped by company. {NAMES_APPEAR}
          </p>
          {own?.(q, type)}
          {own && <h2 className="own8-next">From all candidates</h2>}
          <Interviewers data={data} q={q} demo={demo} open={open} />
        </>
      ) : (
        <>
          <p>
            {demo ? "Fictional examples only · " : "Self-reported experiences · "}
            {type === "HR agency"
              ? "How placement and HR agencies treat candidates, combined across their recruiters."
              : `Recruiters and HR contacts, grouped by LinkedIn profile or by name and employer. ${NAMES_APPEAR}`}
            {type === "Individual" &&
              hiddenCount > 0 &&
              ` ${plural(hiddenCount, "review counts", "reviews count")} towards the company until then.`}{" "}
            Open a name to see every rating.
          </p>
          {own?.(q, type)}
          {own && <h2 className="own8-next">From all candidates</h2>}
          <div className="profiles8">
            {profiles.map((p) => (
              <RecruiterCard key={p.key} p={p} demo={demo} />
            ))}
          </div>
          {!profiles.length && (
            <div className="access-note">
              {q
                ? "No matching profiles. Try another name, agency or company."
                : type === "HR agency"
                  ? "No agency reviews shared yet."
                  : NAMED_MIN > 1
                    ? "No recruiter has enough independent reviews to be named yet."
                    : "No recruiter reviews shared yet."}
            </div>
          )}
        </>
      )}
    </div>
  );
}
