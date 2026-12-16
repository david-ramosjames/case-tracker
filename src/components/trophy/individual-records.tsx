import { Award, BookOpen, BriefcaseBusiness, Headset, Landmark } from "lucide-react";
import { periodLabel, displayValue } from "@/lib/trophy/achievements";
import { HISTORY_START } from "@/lib/trophy/catalog";
import type { IndividualRecord } from "@/lib/trophy/wall";

const groups = [
  { icon: BookOpen, label: "Paralegals", roles: ["paralegal"] },
  { icon: Landmark, label: "Attorneys", roles: ["attorney"] },
  { icon: Headset, label: "Legal assistants & Intake", roles: ["legal_assistant", "intake"] },
];

export function IndividualRecords({ records }: { records: IndividualRecord[] }) {
  if (!records.length) return null;
  return (
    <section className="tr-section tr-book" aria-labelledby="individual-records">
      <div className="tr-section-title">
        <Award size={23} aria-hidden />
        <h2 id="individual-records">Firm-wide individual records</h2>
        <i aria-hidden />
      </div>
      <p className="tr-record-caption">The highest result by one person in a completed week since {periodLabel(HISTORY_START, "month")}.</p>
      <div className="tr-book-columns">
        {groups.map(({ icon: Icon, label, roles }) => (
          <section key={label}>
            <h3><Icon size={19} aria-hidden />{label}</h3>
            <dl>
              {records.filter(record => roles.includes(record.role)).map(({ id, title, metric, best }) => (
                <div key={id}>
                  <dt>{title}</dt>
                  {best ? <>
                    <dd>{displayValue(metric, best.value)}</dd>
                    <dd><b>{best.holder}</b><span>{periodLabel(best.start, "week")}</span></dd>
                  </> : <dd className="tr-unset">No record yet</dd>}
                </div>
              ))}
            </dl>
            {roles.includes("intake") && <p><BriefcaseBusiness size={15} aria-hidden />
              Signing records include everyone credited through the Intake field in Intake Manager.</p>}
            {roles.includes("intake") && records.some(r => (r.metric === "calls" || r.metric === "texts") && !r.best) &&
              <p>Calls and texts need a complete week of Quo reports.</p>}
          </section>
        ))}
      </div>
    </section>
  );
}
