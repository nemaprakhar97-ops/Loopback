import {
  averageText,
  type Average,
  type CompanyResponses,
  type Responses,
} from "@/lib/response-times";

const people = (n: number) => `${n} ${n === 1 ? "candidate" : "candidates"}`;
/** Roles shown before "Show all roles". */
const ROLES_SHOWN = 3;

function Bar({
  kind,
  value,
  scale,
}: {
  kind: "ats" | "person";
  value: Average | null;
  scale: number;
}) {
  return (
    <div className={"resp8-row resp8-" + kind}>
      <span>
        <i className="resp8-key" aria-hidden />
        {kind === "ats" ? "ATS rejection" : "HR communication"}
      </span>
      <b>{value ? averageText(value) : "No data yet"}</b>
      <div className="resp8-bar" aria-hidden>
        {value && <i style={{ width: Math.max(2, (value.days / scale) * 100) + "%" }} />}
      </div>
      {value && (
        <small>
          {value.candidates === 1
            ? "From 1 candidate, rounded"
            : `Average of ${people(value.candidates)}`}
        </small>
      )}
    </div>
  );
}

function Role({ role, data }: { role: string; data: Responses }) {
  return (
    <li>
      <b>{role}</b>
      <span>
        {[
          data.ats &&
            `Automated rejection: ${averageText(data.ats).toLowerCase()} (${people(data.ats.candidates)})`,
          data.person &&
            `a person replied: ${averageText(data.person).toLowerCase()} (${people(data.person.candidates)})`,
        ]
          .filter(Boolean)
          .join(" · ")
          .replace(/^a person/, "A person")}
      </span>
    </li>
  );
}

/**
 * Two bars for the whole company, then one line per role. `scale` is the number of days a
 * full bar stands for: the same on every card, so companies can be compared.
 */
export default function ResponseBars({ data, scale }: { data: CompanyResponses; scale: number }) {
  const role = (r: CompanyResponses["roles"][number]) => (
    <Role key={r.role} role={r.role} data={r} />
  );
  const rest = data.roles.slice(ROLES_SHOWN);
  return (
    <section className="resp8" aria-label={`Response times at ${data.company}`}>
      <Bar kind="ats" value={data.ats} scale={scale} />
      <Bar kind="person" value={data.person} scale={scale} />
      {data.roles.length > 0 && (
        <div className="resp8-roles">
          <h3>By role</h3>
          <ul>{data.roles.slice(0, ROLES_SHOWN).map(role)}</ul>
          {rest.length > 0 && (
            <details>
              <summary>
                Show {rest.length} more {rest.length === 1 ? "role" : "roles"}
              </summary>
              <ul>{rest.map(role)}</ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
