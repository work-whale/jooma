// Helpers the individual templates need. These live here rather than in
// email.ts so a template can import them without a circular import back through
// the registry that email.ts itself imports.
//
// The markup primitives themselves live in ./markup, which has no server
// dependency so the browser preview and the unit runner can use them too.
import "server-only";

// prose() lives in ./markup too (pure), so a template that must load in the
// unit runner can import everything from there.
export { siteUrl, escapeHtml, button, prose, H1, P, SMALL, DIVIDER } from "./markup";

/** Every template renders to this shape. */
export interface RenderedEmail {
  subject: string;
  html: string;
}

/**
 * What every template function looks like. The second argument is the
 * admin-supplied body override, already interpolated; a template passes it
 * through prose() and uses its own wording when the result is null.
 */
export type EmailRenderer = (
  params: Record<string, string>,
  bodyOverride?: string | null,
) => RenderedEmail;
