import {
  agreementClauses,
  agreementFooter,
  agreementIntro,
  type AgreementParty,
} from "@/app/lib/ambassador-agreement";
import s from "./programme.module.css";

/** The agreement's text, from app/lib/ambassador-agreement.ts, as `version`
 *  worded it (the current version when not given). */
export default function AgreementText({ party, version }: { party: AgreementParty; version?: string }) {
  return (
    <>
      <p className={s.contractTitle}>JOOMA LTD: AMBASSADOR AGREEMENT</p>
      <p>{agreementIntro(party, version)}</p>
      {agreementClauses(party, version).map((c) => (
        <div key={c.heading}>
          <h3>{c.heading}</h3>
          {c.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {c.bullets && (
            <ul>
              {c.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
          {c.after?.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      ))}
      <p style={{ marginTop: 22, color: "var(--j-faint)", fontSize: ".82rem" }}>{agreementFooter(version)}</p>
    </>
  );
}
