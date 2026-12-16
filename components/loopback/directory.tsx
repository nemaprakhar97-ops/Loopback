import { useState } from "react";
import type { ExperienceReview as Review } from "@/lib/types";
import { personKey } from "./data";
import { NAMED_MIN, type CompanyStats } from "@/lib/levels";
type Item = {
  name: string;
  context: string;
  reviews: Review[];
  scores: number[];
  conduct: string[];
  hours: string[];
};
const norm = (s: string) => s.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
export function groups(data: Review[], type: string) {
  const map = new Map<string, Item>();
  for (const r of data) {
    function push(
      key: string,
      name: string,
      context: string,
      score: number,
      conduct = "",
      hours = "",
    ) {
      const item =
        map.get(key) ||
        ({ name, context, reviews: [], scores: [], conduct: [], hours: [] } as Item);
      if (item.reviews.some((x) => x.id === r.id)) return;
      item.reviews.push(r);
      if (score) item.scores.push(score);
      if (conduct && conduct !== "Not recorded") item.conduct.push(conduct);
      if (hours && hours !== "Not discussed") item.hours.push(hours);
      map.set(key, item);
    }
    if (type === "Interviewer") {
      for (const round of r.rounds || [])
        for (const p of round.people)
          if (p.name)
            push(
              norm(p.name) + "|" + norm(r.company),
              p.name,
              r.company,
              p.rating,
              p.conduct,
              p.balance,
            );
    } else if (type === "HR agency") {
      if (r.agency) push(norm(r.agency), r.agency, "Agency · recruiter communication", r.rating);
    } else if (r.coordinator || r.linkedinUrl)
      // Reviews whose recruiter name is hidden count only towards the company.
      push(personKey(r), r.coordinator || "Recruiter", r.agency || r.company, r.rating);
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
function Companies({
  list,
  demo,
  q,
  minimum,
  openCompany,
}: {
  list: CompanyStats[];
  demo: boolean;
  q: string;
  minimum: number;
  openCompany: (company: string) => void;
}) {
  const shown = list.filter((c) => norm(c.company).includes(norm(q)));
  return (
    <>
      <div className="profiles8">
        {shown.map((c) => (
          <article key={c.company}>
            <small>
              {demo ? "Fictional · " : ""}
              {c.reviews} {c.reviews === 1 ? "review" : "reviews"} from {c.contributors}{" "}
              {c.contributors === 1 ? "person" : "people"}
              {c.contributors < 5 ? " · Small sample" : ""}
            </small>
            <h2>
              <button onClick={() => openCompany(c.company)}>{c.company}</button>
            </h2>
            <p>HR communication · {c.rating.toFixed(1)} / 5</p>
            {rateMeter("Ended in silence", c.silenceRate, true)}
            {rateMeter("Told the decision", c.decisionRate)}
            {rateMeter("Updates on time", c.onTimeRate)}
            {rateMeter("Feedback given", c.feedbackRate)}
            <button className="button secondary" onClick={() => openCompany(c.company)}>
              Read candidate reviews
            </button>
          </article>
        ))}
      </div>
      {!shown.length && (
        <div className="access-note">
          {q
            ? "No company matches yet. Scores appear once " +
              minimum +
              " people have shared a review."
            : "No company has enough reviews yet. Scores appear once " +
              minimum +
              " people have shared a review."}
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
  companiesDemo,
  companyMinimum,
}: {
  data: Review[];
  open: (title: string, items: Review[]) => void;
  demo: boolean;
  companies: CompanyStats[];
  companiesDemo: boolean;
  companyMinimum: number;
}) {
  const [type, choose] = useState("Company"),
    [q, query] = useState("");
  const hiddenCount = demo ? 0 : data.filter((r) => r.namesHidden && !r.mine).length;
  const openCompany = (company: string) =>
    open(
      company,
      data.filter((r) => norm(r.company) === norm(company)),
    );
  const people = groups(data, type).filter(([, p]) =>
    norm(
      [
        p.name,
        p.context,
        ...p.reviews.map((r) =>
          [r.company, r.coordinator, r.linkedinUrl, r.role, r.agency].join(" "),
        ),
      ].join(" "),
    ).includes(norm(q)),
  );
  return (
    <div className="dir8">
      <div className="dirHead">
        <div className="seg8">
          {["Company", "Individual", "HR agency", "Interviewer"].map((t) => (
            <button
              type="button"
              key={t}
              aria-pressed={type === t}
              onClick={() => {
                choose(t);
                query("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
        <input
          aria-label="Search profiles"
          className="input"
          placeholder="Name, agency, company or LinkedIn URL"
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
      {type === "Company" ? (
        <>
          <p>
            {companiesDemo ? "Fictional examples only · " : "Open to everyone · "}How companies
            treat candidates, from self-reported reviews. A company appears once {companyMinimum}{" "}
            different people have shared a review.
          </p>
          <Companies
            list={companies}
            demo={companiesDemo}
            q={q}
            minimum={companyMinimum}
            openCompany={openCompany}
          />
        </>
      ) : (
        <>
          <p>
            {demo ? "Fictional examples only · " : "Self-reported experiences · "}4–5 stars
            positive, 3 mixed, 1–2 negative. Meters exclude unanswered items.{" "}
            {type === "HR agency"
              ? "Agency scores combine recruiter ratings on agency-linked applications."
              : type === "Interviewer"
                ? "First rating per interviewer per review. Names are grouped by company."
                : "Profiles use the LinkedIn URL or name and employer."}{" "}
            {type !== "HR agency" &&
              `A person's name appears once ${NAMED_MIN} different people have reviewed them.`}
            {type !== "HR agency" &&
              hiddenCount > 0 &&
              ` ${hiddenCount} ${hiddenCount === 1 ? "review counts" : "reviews count"} towards the company until then.`}
          </p>
          <div className="profiles8">
            {people.map(([key, p]) => {
              const a = p.reviews,
                total = p.scores.length,
                pos = p.scores.filter((n) => n >= 4).length,
                neg = p.scores.filter((n) => n <= 2).length;
              const interviewed = type === "Interviewer";
              const show = () => {
                if (!demo)
                  window.dispatchEvent(
                    new CustomEvent("loopback-action", {
                      detail:
                        type === "Individual"
                          ? "individual_opened"
                          : interviewed
                            ? "interviewer_opened"
                            : "agency_opened",
                    }),
                  );
                open(p.name, a);
              };
              return (
                <article key={key}>
                  <small>
                    {demo ? "Fictional · " : ""}
                    {a.length} {a.length === 1 ? "review" : "reviews"}
                    {a.length < 5 ? " · Small sample" : ""}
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
                  {interviewed ? (
                    <>
                      {meter(
                        "Respectful",
                        p.conduct.map((c) => c === "Respectful"),
                      )}
                      {meter(
                        "Clear or flexible hours",
                        p.hours.map((c) => ["Clear boundaries", "Flexible hours"].includes(c)),
                      )}
                      {meter(
                        "Would rate 4 or 5",
                        p.scores.map((n) => n >= 4),
                      )}
                    </>
                  ) : (
                    <>
                      {meter(
                        "Updates on time",
                        a
                          .filter((r) => r.promised === "yes" && r.onTime !== "not-applicable")
                          .map((r) => r.onTime === "yes"),
                      )}
                      {meter(
                        "Decision communicated",
                        a.filter((r) => r.closure !== "ongoing").map((r) => r.closure === "yes"),
                      )}
                      {meter(
                        "Feedback provided",
                        a
                          .filter((r) => r.feedback !== "Not requested")
                          .map((r) => !["None", "Requested, no reply"].includes(r.feedback)),
                      )}
                      {meter(
                        "Actionable feedback",
                        a
                          .filter(
                            (r) =>
                              !["None", "Requested, no reply", "Not requested"].includes(
                                r.feedback,
                              ),
                          )
                          .map((r) => r.feedback === "Actionable"),
                      )}
                    </>
                  )}
                  <button className="button secondary" onClick={show}>
                    Read candidate reviews
                  </button>
                </article>
              );
            })}
          </div>
          {!people.length && (
            <div className="access-note">
              {q
                ? "No matching profiles. Try another name or company."
                : "No shared profiles in this category yet."}
            </div>
          )}
        </>
      )}
    </div>
  );
}
