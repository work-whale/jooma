import { planCredits } from "@/app/lib/plans";
import Reveal from "./Reveal";
import shared from "./landing.module.css";
import styles from "./ValueBand.module.css";

/**
 * The Pro proposition in three points.
 *
 * The credits come from planCredits rather than being typed here, so this band
 * cannot quote an allowance the guard does not grant. It deliberately carries
 * no price and no tool count: the pricing section and the FAQ state the price,
 * and the hero, tools grid and FAQ state the count. Saying them a third time
 * here only meant one more place to keep right.
 *
 * "Unlimited refining" is true of every paid plan and the trial (refinesPerWeek
 * is null in plan-config); only Free is capped, so the line says paid.
 */
export default function ValueBand() {
  const credits = planCredits("pro");

  return (
    <section className={shared.sec}>
      <div className={shared.shell}>
        <Reveal className={styles.band}>
          <h2>Pro has everything included.</h2>
          <div className={styles.row}>
            <div className={styles.cell}>
              <p className={styles.figure}>{credits?.toLocaleString("en-GB")}</p>
              <p className={styles.caption}>resources a month, spent however you like</p>
            </div>
            <div className={styles.cell}>
              <p className={styles.figure}>Every</p>
              <p className={styles.caption}>tool, nothing locked behind a higher tier</p>
            </div>
            <div className={styles.cell}>
              <p className={styles.figure}>Unlimited</p>
              <p className={styles.caption}>refining with Jo on every paid plan</p>
            </div>
          </div>
          <p className={styles.foot}>Cancel any time. Everything you make stays yours.</p>
        </Reveal>
      </div>
    </section>
  );
}
