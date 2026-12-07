/* eslint-disable @next/next/no-img-element */

// Static preview grid: 6 sample tools x (current v2 icon + 3 draft
// directions) x 3 render sizes x 2 backgrounds. Pure presentation, no data
// fetching, so this stays a plain component rather than a "View" split.

const SIZES = [24, 40, 64] as const;

type IconPath = (slug: string, v2Icon: string) => string;

const DIRECTIONS: { id: string; label: string; path: IconPath }[] = [
  { id: "live", label: "Current (v2)", path: (_slug, v2Icon) => `/icons/v2/${v2Icon}.svg` },
  { id: "refined-line", label: "A - Refined line", path: (slug) => `/icons/drafts/refined-line/${slug}.svg` },
  { id: "solid-duotone", label: "B - Solid duotone", path: (slug) => `/icons/drafts/solid-duotone/${slug}.svg` },
  { id: "glass-gradient", label: "C - Glass gradient", path: (slug) => `/icons/drafts/glass-gradient/${slug}.svg` },
  { id: "glass-deep", label: "G - Deep glass", path: (_slug, v2Icon) => `/icons/drafts/glass-deep/${v2Icon}.svg` },
  { id: "glass-simple", label: "H - Simple glass", path: (_slug, v2Icon) => `/icons/drafts/glass-simple/${v2Icon}.svg` },
];

const SAMPLE_TOOLS = [
  { name: "Lesson Plan", slug: "lesson-plan", v2Icon: "planner" },
  { name: "Quizzes", slug: "quizzes", v2Icon: "quiz" },
  { name: "Slides", slug: "slides", v2Icon: "presentation" },
  { name: "Worksheets", slug: "worksheets", v2Icon: "worksheet" },
  { name: "Reports", slug: "reports", v2Icon: "report" },
  { name: "Risk Assessment", slug: "risk-assessment", v2Icon: "risk-assessment" },
] as const;

// Every icon in public/icons/v2, for the full-set comparison.
const ALL_V2 = [
  "assembly", "behaviour-support-plan", "comprehension", "cover-lesson", "cpd-slideshow", "ect-report",
  "exam", "eyfs", "eyfs-action-plan", "homework", "inspection-prep", "intervention", "learning-walk",
  "lesson-observation", "letter-writer", "medium-term", "meeting-planner", "model-answer", "model-text",
  "newsletter", "one-page-profile", "performance-management", "phonics", "planner", "policy",
  "presentation", "pupil-premium", "quiz", "report", "risk-assessment", "sensory", "sip",
  "smart-targets", "topic", "worksheet",
] as const;

function Swatch({ src, size, bg }: { src: string; size: number; bg: "light" | "dark" }) {
  return (
    <div
      className="flex items-center justify-center rounded-md"
      style={{
        width: size + 16,
        height: size + 16,
        background: bg === "light" ? "#F1EFE3" : "#1C1B1B",
      }}
    >
      <img src={src} alt="" width={size} height={size} />
    </div>
  );
}

export default function IconDraftsView() {
  return (
    <div className="p-6 max-w-[1400px]">
      <h1 className="text-xl font-semibold mb-1">Tool icon drafts</h1>
      <p className="text-sm mb-6" style={{ color: "#6b7280" }}>
        Admin-only, not linked from the sidebar. Reached directly at{" "}
        <code>/admin/icon-drafts</code>. Nothing here is live - drafts sit in{" "}
        <code>public/icons/drafts/&lt;direction&gt;/&lt;slug&gt;.svg</code>, notes in{" "}
        <code>docs/tool-icon-drafts.md</code>.
      </p>

      <section className="mb-10 border-b pb-8">
        <h2 className="text-base font-semibold mb-1">G and H - Deep glass, every tool</h2>
        <p className="text-sm mb-4" style={{ color: "#6b7280" }}>
          The live v2 artwork on a glass tile deepened toward the dashboard ink. Top to bottom: live, G (full colour),
          H (simple two-tone). Drawn by <code>scripts/gen-glass-icons.mjs</code> and <code>scripts/gen-glass-simple.mjs</code>.
        </p>
        <div className="flex flex-wrap gap-x-6 gap-y-4">
          {ALL_V2.map((key) => (
            <div key={key} className="flex flex-col items-center gap-1">
              <img src={`/icons/v2/${key}.svg`} alt="" width={48} height={48} />
              <img src={`/icons/drafts/glass-deep/${key}.svg`} alt="" width={48} height={48} />
              <img src={`/icons/drafts/glass-simple/${key}.svg`} alt="" width={48} height={48} />
              <span className="text-[10px]" style={{ color: "#6b7280" }}>
                {key}
              </span>
            </div>
          ))}
        </div>
      </section>

      {SAMPLE_TOOLS.map((tool) => (
        <section key={tool.slug} className="mb-10 border-b pb-8 last:border-b-0">
          <h2 className="text-base font-semibold mb-3">{tool.name}</h2>
          <div className="overflow-x-auto">
            <table className="border-collapse">
              <thead>
                <tr>
                  <th className="text-left text-xs font-medium pr-4 pb-2" style={{ color: "#6b7280" }}>
                    Size
                  </th>
                  {DIRECTIONS.map((d) => (
                    <th key={d.id} className="text-left text-xs font-medium pr-6 pb-2" style={{ color: "#6b7280" }}>
                      {d.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SIZES.map((size) => (
                  <tr key={size}>
                    <td className="pr-4 py-2 text-xs font-mono align-middle" style={{ color: "#6b7280" }}>
                      {size}px
                    </td>
                    {DIRECTIONS.map((d) => {
                      const src = d.path(tool.slug, tool.v2Icon);
                      return (
                        <td key={d.id} className="pr-6 py-2 align-middle">
                          <div className="flex gap-2">
                            <Swatch src={src} size={size} bg="light" />
                            <Swatch src={src} size={size} bg="dark" />
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
