import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { createClient } from "@/app/lib/auth/server";
import { getCopy } from "@/app/lib/copy";
import { visitorsAllTime } from "@/app/lib/vercelAnalytics";
import { publicShowcase } from "@/app/lib/showcase";
import { SITE_DESCRIPTION } from "@/app/lib/seo/brand";
import {
  faqPage,
  graph,
  organization,
  softwareApplication,
  toScript,
  website,
} from "@/app/lib/seo/jsonld";
import { faqQuestions } from "@/app/lib/landing/faq";

import { SquircleDefs } from "@/app/components/v2/Squircle";
import LandingNav from "@/app/components/landing/v2/LandingNav";
import HeroV3 from "@/app/components/landing/v2/HeroV3";
import InsideJooma from "@/app/components/landing/v2/InsideJooma";
import ProblemStats from "@/app/components/landing/v2/ProblemStats";
import Showcase from "@/app/components/landing/v2/Showcase";
import AskJoDemo from "@/app/components/landing/v2/AskJoDemo";
import Staffroom from "@/app/components/landing/v2/Staffroom";
import ToolsGrid from "@/app/components/landing/v2/ToolsGrid";
import ValueBand from "@/app/components/landing/v2/ValueBand";
import Pricing from "@/app/components/landing/v2/Pricing";
import Faq from "@/app/components/landing/v2/Faq";
import ClosingCta from "@/app/components/landing/v2/ClosingCta";
import SiteFooter from "@/app/components/landing/v2/SiteFooter";
import CyberMondayBar from "@/app/components/landing/v2/CyberMondayBar";
import { cyberMondayActive } from "@/app/lib/cyber-monday";
import styles from "@/app/components/landing/v2/landing.module.css";

/* The canonical is load bearing, not decoration. The apex 307s to www, so
 * Google has seen this page at two addresses, found no declaration of which one
 * counts, and reported "Duplicate without user-selected canonical" while
 * choosing a version itself. That guess is what the icon and every other
 * page-level signal then attach to. Relative on purpose: it resolves against
 * metadataBase in app/layout.tsx, so the host is stated in exactly one place. */
export const metadata: Metadata = {
  title: "Jooma: UK teaching resources, made in about a minute",
  description: SITE_DESCRIPTION,
  alternates: { canonical: "/" },
};

export default async function LandingPage({
  searchParams,
}: {
  searchParams: Promise<{
    code?: string;
    next?: string;
    error?: string;
    error_code?: string;
  }>;
}) {
  // OAuth fallback: if Supabase falls back to the Site URL (e.g. the exact
  // `/auth/callback` redirect wasn't allowlisted, or a www/apex mismatch), the
  // `?code=` can land here on the root. Forward it to the real callback so the
  // PKCE code still gets exchanged for a session instead of being dropped.
  const { code, next, error, error_code } = await searchParams;
  if (code) {
    const params = new URLSearchParams({ code });
    if (next) params.set("next", next);
    redirect(`/auth/callback?${params.toString()}`);
  }

  // Same fallback, failure path. A rejected sign-in lands here as
  // `?error=access_denied&error_code=user_banned`, and without this the hero
  // page renders as if nothing happened: a suspended teacher is bounced to
  // the marketing page with no explanation at all.
  //
  // Forwarded to /login, which owns the messaging. Note Supabase repeats these
  // values in the URL fragment too; the fragment never reaches the server, so
  // the login page reads that itself for the cases that arrive fragment-only.
  if (error || error_code) {
    redirect(`/login?error=${encodeURIComponent(error_code ?? error ?? "auth")}`);
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // The hero's count is the admin Stats visitor figure, all time. Fetched beside
  // the copy and the showcase rather than after them: none depends on another.
  const [copy, visitors, showcase] = await Promise.all([
    getCopy(),
    visitorsAllTime(),
    publicShowcase(6),
  ]);

  let firstName: string | null = null;
  let fullName: string | null = null;
  let avatarUrl: string | null = null;
  let isAdmin = false;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("first_name, surname, avatar_url, is_admin")
      .eq("id", user.id)
      .maybeSingle();
    firstName = profile?.first_name ?? null;
    // The avatar's initials want both names; the button label wants just the
    // first, which is why both are passed rather than derived in the component.
    fullName =
      [profile?.first_name, profile?.surname].filter(Boolean).join(" ") || null;
    avatarUrl = profile?.avatar_url ?? null;
    isAdmin = profile?.is_admin ?? false;
  }

  const cyberMonday = cyberMondayActive();

  // `jooma-v2` is the token scope: every --j-* custom property is declared
  // against that class in globals.css, so without it on the wrapper the whole
  // page renders with unresolved variables and no styling at all.
  return (
    <div className={`jooma-v2 ${styles.page}`}>
      {/* What the page is, for search engines and assistants: the
          organisation, the site, the app with its prices, and the FAQ. Built in
          app/lib/seo/jsonld.ts from the same sources the visible page uses.
          The Organization logo is the one Google shows beside a search result.
          Without it a crawler infers one from the favicon, which is how a
          long-replaced logo survives in the results for months. It is the
          round-light export on purpose: favicon.ico and apple-icon are circular
          with transparent corners, which renders badly on a white card. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: toScript(
            graph([organization(), website(), softwareApplication(), faqPage(faqQuestions())]),
          ),
        }}
      />

      {/* The superellipse every tool tile clips to. Must live on the page
          itself: `clip-path: url(#jsq)` resolves against this document. */}
      <SquircleDefs />

      <LandingNav
        email={user?.email ?? null}
        name={firstName}
        fullName={fullName}
        avatarUrl={avatarUrl}
        isAdmin={isAdmin}
        visitors={visitors}
      />

      <main>
        <HeroV3
          eyebrow={copy["home.hero.eyebrow"]}
          headline={copy["home.hero.h1"]}
          sub={copy["home.hero.sub"]}
          visitors={visitors}
          showcase={showcase}
        />

        <ProblemStats />

        <InsideJooma />

        <Showcase
          alt
          bare
          eyebrow="Ask Jo"
          title="Ask for a change. Jo makes it on the page."
          lede="Once a resource is made, tell Jo what you want different in plain English. Easier, harder, shorter, a new question. Jo edits the page in front of you and you can undo any change."
          points={[
            "Change one question or the whole sheet",
            "Works on sheets, slides and documents",
            "Every change can be undone",
            "No prompts to learn",
          ]}
          cta={{ href: "/signup", label: "Try Jo" }}
        >
          <AskJoDemo />
        </Showcase>

        <Staffroom />

        {/* TESTIMONIALS GO HERE.
            The single biggest conversion item still missing from this page, and
            deliberately not faked: it needs a named teacher, their school and
            their photo, with permission. Drops in between the staffroom and the
            tools grid without disturbing either. */}

        <ToolsGrid signedIn={!!user} />

        <ValueBand />

        {/* Jooma 4.5: four plans from plan-config (pricing-view). While Cyber
            Monday runs, yearly shows the half price first year. */}
        <Pricing cyberMonday={cyberMonday} />

        <Faq />

        <ClosingCta />
      </main>

      <SiteFooter />

      {/* Cyber Monday 2026: the floating bar, until Sunday midnight. Checked
          here on the server and again by the bar's own countdown. */}
      {cyberMonday && <CyberMondayBar />}
    </div>
  );
}
