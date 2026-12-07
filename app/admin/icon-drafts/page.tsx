import { requireSection } from "../access";
import IconDraftsView from "./IconDraftsView";

export const dynamic = "force-dynamic";

/**
 * Admin-only preview of the tool icon redesign (3 draft directions x 6
 * sample tools), next to the current live v2 icon, at the sizes those icons
 * actually render at in the app. Not linked from the sidebar - reached
 * directly at /admin/icon-drafts. Nothing here replaces a live icon; the
 * drafts live in public/icons/drafts/<direction>/<slug>.svg.
 *
 * Gated on `see_product` - the same permission as /admin/tools, since this
 * is a tools-configuration preview, not content, money or people.
 */
export default async function AdminIconDraftsPage() {
  await requireSection("see_product");

  return <IconDraftsView />;
}
