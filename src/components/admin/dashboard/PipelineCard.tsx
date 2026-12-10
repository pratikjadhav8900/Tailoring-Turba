import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { PipelineStage } from "@/lib/admin/dashboardData";
import s from "./Dashboard.module.css";

export default function PipelineCard({ stages }: { stages: PipelineStage[] }) {
  const max = Math.max(1, ...stages.map((st) => st.count));
  const open = stages.filter((st) => st.key !== "delivered").reduce((a, st) => a + st.count, 0);

  return (
    <section className={s.card} aria-labelledby="pipeline-title">
      <div className={s.cardHead}>
        <div>
          <h2 id="pipeline-title" className={s.cardTitle}>Order pipeline</h2>
          <p className={s.cardSub}>
            {open > 0 ? `${open} open from first inquiry to doorstep` : "Nothing in flight right now"}
          </p>
        </div>
      </div>

      <ol className={s.stageList}>
        {stages.map((st, i) => (
          <li key={st.key}>
            <Link href={st.href} className={s.stageRow} aria-label={`${st.label}: ${st.count}`}>
              <span className={`${s.stageNum} ${st.count > 0 ? s.stageNumActive : ""}`} aria-hidden="true">
                {i + 1}
              </span>
              <span className={s.stageLabel}>
                {st.label}
                {st.key === "review" && st.count > 0 && <span className={s.needsAction}>Action needed</span>}
              </span>
              <span className={`${s.stageCount} ${st.count === 0 ? s.stageZero : ""}`}>{st.count}</span>
              <ChevronRight size={14} className={s.chev} aria-hidden="true" />
              <span className={s.stageMeter}>
                <span className={s.stageHint}>{st.hint}</span>
                <span className={s.track}>
                  <span
                    className={s.fill}
                    style={{ width: st.count ? `${Math.max(4, (st.count / max) * 100)}%` : 0, display: "block" }}
                  />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
