import { withSentryConfig } from "@sentry/nextjs";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // 75 is the default every other image uses; 90 is the landing dashboard
  // picture (InsideJooma). Next 16 coerces any quality not listed here to the
  // closest one that is, and refuses it outright on a direct /_next/image call.
  images: { qualities: [75, 90] },
  // A second local build for E2E (NEXT_DIST_DIR=.next-e2e), so a test server
  // can run beside one already serving `.next`. Unset everywhere else.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
};

// A build on a developer's machine, for testing against staging
// (JOOMA_LOCAL_BUILD=1, set by `pnpm build:local`). It must not upload source
// maps or create a release in Sentry: the auth token is in .env.local and
// .env.sentry-build-plugin, so without this every local build would.
const localBuild = process.env.JOOMA_LOCAL_BUILD === "1";

export default withSentryConfig(nextConfig, {
  // For all available options, see:
  // https://www.npmjs.com/package/@sentry/webpack-plugin#options

  org: "jooma-ai",

  sourcemaps: { disable: localBuild },
  release: { create: !localBuild, finalize: !localBuild },

  project: "jooma",

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,

  // For all available options, see:
  // https://docs.sentry.io/platforms/javascript/guides/nextjs/manual-setup/

  // Upload a larger set of source maps for prettier stack traces (increases build time)
  widenClientFileUpload: true,

  // Route browser requests to Sentry through a Next.js rewrite to circumvent ad-blockers.
  // This can increase your server load as well as your hosting bill.
  // Note: Check that the configured route will not match with your Next.js middleware, otherwise reporting of client-
  // side errors will fail.
  tunnelRoute: "/monitoring",

  webpack: {
    // Enables automatic instrumentation of Vercel Cron Monitors. (Does not yet work with App Router route handlers.)
    // See the following for more information:
    // https://docs.sentry.io/product/crons/
    // https://vercel.com/docs/cron-jobs
    automaticVercelMonitors: true,

    // Tree-shaking options for reducing bundle size
    treeshake: {
      // Automatically tree-shake Sentry logger statements to reduce bundle size
      removeDebugLogging: true,
    },
  }
});
