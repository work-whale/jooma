import Image from "next/image";
import styles from "./InsideJooma.module.css";

/*
 * "Inside Jooma": the real app, on a dark band, with the three colour rules it
 * is built on.
 *
 * The picture is a screenshot of the actual signed-in Today page (a seeded
 * test teacher, no real names), so it must be retaken when Today changes. The
 * file is public/landing/inside-jooma.png, captured at twice the displayed size
 * (2880 x 1800, same 16:10 shape as the 1440 x 900 below) so a retina screen
 * gets a sharp copy.
 *
 * width and height here are the intrinsic ratio only; CSS sets the displayed
 * size. quality 90 must be listed in images.qualities in next.config.ts, or
 * Next coerces it to the closest allowed value. With the default deviceSizes
 * (640, 750, 828, 1080, 1200, 1920, 2048, 3840) a 1200px wide slot on a 2x
 * screen needs 2400px, so the browser picks the 3840 candidate. The optimiser
 * never enlarges, so it serves the file's own 2880px.
 */

const RULES = [
  { dot: "res", text: "Purple is what a resource costs, and nothing else" },
  { dot: "pic", text: "Orange is picture slides, and nothing else" },
  { dot: "make", text: "Tools are coloured by what they are for" },
] as const;

export default function InsideJooma() {
  return (
    <section className={styles.band} aria-labelledby="inside-jooma-title">
      <div className={styles.inner}>
        <p className={styles.eyebrow}>Inside Jooma</p>
        <h2 id="inside-jooma-title" className={styles.title}>
          Not a chat window. A place to work.
        </h2>
        <p className={styles.lede}>
          Your tools, your library, your colleagues and your week, in one screen that opens on what you need
          next. This is the actual product, not an illustration of it.
        </p>
        <ul className={styles.rules}>
          {RULES.map((r) => (
            <li key={r.dot}>
              <span className={`${styles.dot} ${styles[r.dot]}`} aria-hidden />
              {r.text}
            </li>
          ))}
        </ul>
        <div className={styles.frame}>
          <Image
            src="/landing/inside-jooma.png"
            alt="The Jooma Today page: the sidebar with the resources meter, Ask Jo, and the most used tools with what each costs."
            width={1440}
            height={900}
            sizes="(max-width: 1200px) 100vw, 1200px"
            quality={90}
            className={styles.shot}
          />
        </div>
      </div>
    </section>
  );
}
