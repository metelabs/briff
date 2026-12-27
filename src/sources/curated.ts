// Curated official feeds (plan §7.2). Every URL was checked to answer 200 with a
// parseable feed; vendors without a feed are listed in docs/SOURCES.md instead of
// being scraped. `traits` and `serviceKey` decide which orgs a feed is relevant to; no feed goes
// to everyone. A tool that no manifest names (Dokploy, Claude Code) is picked on a manual stack.
// Runtime sources (`runtime`) reach orgs whose repos declare that runtime; see
// RUNTIME_SOURCES below and docs/SOURCES.md for the verification and the gaps.

import type { RuntimeId } from "@scan/runtimes";

import { advisoriesUrl } from "./github-advisories";

export type CuratedKind = "rss" | "changelog_md" | "github_advisories";

/** security: fetched hourly, runtime security items emailed without the LLM; others every 6h. */
export type SourceClass = "security" | "releases" | "news";

export interface CuratedSource {
  name: string;
  kind: CuratedKind;
  url: string;
  serviceKey?: string;
  traits: string[];
  /** Human page for changelog_md sources; item links point at its anchors. */
  pageUrl?: string;
  runtime?: RuntimeId;
  /** Defaults to `news`. */
  class?: SourceClass;
}

/** Feeds that once went to every org; syncCuratedSources retires the rows they left behind. */
export const RETIRED_SOURCES = {
  /** Read from the repository's releases for whoever picks the tool. */
  disabled: ["https://raw.githubusercontent.com/anthropics/claude-code/main/CHANGELOG.md"],
  /** Also the release feed of the picked tool, so the row stays as that. */
  toolFeeds: [
    { url: "https://github.com/Dokploy/dokploy/releases.atom", name: "Dokploy/dokploy releases" },
  ],
} as const;

const PLATFORM_SOURCES: CuratedSource[] = [
  {
    name: "Claude Platform release notes",
    kind: "rss",
    url: "https://platform.claude.com/docs/en/release-notes/feed.xml",
    serviceKey: "anthropic",
    traits: [],
  },
  {
    name: "Expo blog",
    kind: "rss",
    url: "https://expo.dev/blog/rss.xml",
    serviceKey: "expo",
    traits: ["expo"],
  },
  {
    name: "Expo changelog",
    kind: "rss",
    url: "https://expo.dev/changelog/rss.xml",
    serviceKey: "expo",
    traits: ["expo"],
  },
  {
    name: "Next.js blog",
    kind: "rss",
    url: "https://nextjs.org/feed.xml",
    serviceKey: "nextjs",
    traits: ["nextjs"],
  },
  {
    name: "Vercel blog",
    kind: "rss",
    url: "https://vercel.com/atom",
    serviceKey: "vercel",
    traits: [],
  },
  {
    name: "RevenueCat blog",
    kind: "rss",
    url: "https://www.revenuecat.com/blog/rss.xml",
    serviceKey: "revenuecat",
    traits: ["in-app-purchases"],
  },
  {
    name: "Sentry changelog",
    kind: "rss",
    url: "https://sentry.io/changelog/feed.xml",
    serviceKey: "sentry",
    traits: [],
  },
  {
    name: "Apple Developer News",
    kind: "rss",
    url: "https://developer.apple.com/news/rss/news.rss",
    traits: ["ios"],
  },
  {
    name: "Android Developers Blog",
    kind: "rss",
    url: "https://android-developers.googleblog.com/feeds/posts/default",
    traits: ["android"],
  },
];

function feed(
  runtime: RuntimeId,
  sourceClass: SourceClass,
  name: string,
  url: string
): CuratedSource {
  const ecosystem = (
    { php: "Packagist", ruby: "RubyGems", rust: "crates.io" } as Readonly<Record<string, string>>
  )[runtime];
  return {
    name,
    kind: "rss",
    url,
    traits: ecosystem ? [`scope:runtime:${runtime}`, `scope:ecosystem:${ecosystem}`] : [],
    runtime,
    class: sourceClass,
  };
}

function advisories(runtime: RuntimeId, owner: string, repo: string): CuratedSource {
  return {
    name: `${owner}/${repo} security advisories`,
    kind: "github_advisories",
    url: advisoriesUrl(owner, repo),
    traits: [],
    runtime,
    class: "security",
  };
}

/**
 * Official security and release channels per runtime id (packages/scan/src/runtimes.ts).
 * Every URL answered 200 and parsed on 22 Oct 2026; GitHub advisory repos are the
 * ones that publish advisories. Runtimes without a channel are listed in docs/SOURCES.md.
 */
export const RUNTIME_SOURCES: CuratedSource[] = [
  feed("php", "security", "PHP news", "https://www.php.net/feed.atom"),
  advisories("php", "php", "php-src"),
  feed(
    "node",
    "security",
    "Node.js vulnerability blog",
    "https://nodejs.org/en/feed/vulnerability.xml"
  ),
  feed("node", "releases", "Node.js releases", "https://nodejs.org/en/feed/releases.xml"),
  feed(
    "python",
    "security",
    "Python security-announce",
    "https://mail.python.org/archives/list/security-announce@python.org/feed/"
  ),
  feed("python", "releases", "Python releases", "https://www.python.org/downloads/feed.rss"),
  feed("go", "releases", "golang/go releases", "https://github.com/golang/go/tags.atom"),
  feed("ruby", "security", "Ruby news", "https://www.ruby-lang.org/en/feeds/news.rss"),
  advisories("dotnet", "dotnet", "runtime"),
  advisories("dotnet", "dotnet", "aspnetcore"),
  feed(
    "dotnet",
    "releases",
    "dotnet/core releases",
    "https://github.com/dotnet/core/releases.atom"
  ),
  feed("rust", "security", "Rust blog", "https://blog.rust-lang.org/feed.xml"),
  advisories("rust", "rust-lang", "rust"),
  feed("postgres", "security", "PostgreSQL news", "https://www.postgresql.org/news.rss"),
  feed("postgres", "releases", "PostgreSQL versions", "https://www.postgresql.org/versions.rss"),
  advisories("mariadb", "MariaDB", "server"),
  feed(
    "mariadb",
    "releases",
    "MariaDB/server releases",
    "https://github.com/MariaDB/server/releases.atom"
  ),
  advisories("redis", "redis", "redis"),
  feed("redis", "releases", "redis/redis releases", "https://github.com/redis/redis/releases.atom"),
  advisories("valkey", "valkey-io", "valkey"),
  feed(
    "valkey",
    "releases",
    "valkey-io/valkey releases",
    "https://github.com/valkey-io/valkey/releases.atom"
  ),
  feed("nginx", "security", "nginx news", "https://nginx.org/index.rss"),
  advisories("deno", "denoland", "deno"),
  feed(
    "deno",
    "releases",
    "denoland/deno releases",
    "https://github.com/denoland/deno/releases.atom"
  ),
  feed("bun", "releases", "oven-sh/bun releases", "https://github.com/oven-sh/bun/releases.atom"),
];

function ecosystemFeed(name: string, url: string, ...scopes: string[]): CuratedSource {
  return { name, url, kind: "rss", class: "news", traits: scopes.map((s) => `scope:${s}`) };
}

export const ECOSYSTEM_SOURCES: CuratedSource[] = [
  ecosystemFeed("Laravel blog", "https://laravel.com/feed", "ecosystem:Packagist", "runtime:php"),
  ecosystemFeed(
    "Symfony blog",
    "https://feeds.feedburner.com/symfony/blog",
    "ecosystem:Packagist",
    "runtime:php"
  ),
  ecosystemFeed(
    "Python Insider",
    "https://blog.python.org/feeds/posts/default",
    "ecosystem:PyPI",
    "runtime:python"
  ),
  ecosystemFeed(
    "Django weblog",
    "https://www.djangoproject.com/rss/weblog/",
    "ecosystem:PyPI",
    "runtime:python"
  ),
  ecosystemFeed(
    "FastAPI releases",
    "https://github.com/fastapi/fastapi/releases.atom",
    "ecosystem:PyPI",
    "runtime:python"
  ),
  ecosystemFeed(
    "uv changelog",
    "https://github.com/astral-sh/uv/releases.atom",
    "ecosystem:PyPI",
    "runtime:python"
  ),
  ecosystemFeed(
    "Rails blog",
    "https://rubyonrails.org/feed.xml",
    "ecosystem:RubyGems",
    "runtime:ruby"
  ),
  ecosystemFeed("Go blog", "https://go.dev/blog/feed.atom", "ecosystem:Go", "runtime:go"),
  ecosystemFeed(
    ".NET blog",
    "https://devblogs.microsoft.com/dotnet/feed/",
    "ecosystem:NuGet",
    "runtime:dotnet"
  ),
  ecosystemFeed("Spring blog", "https://spring.io/blog.atom", "ecosystem:Maven", "runtime:java"),
  ecosystemFeed("Inside Java", "https://inside.java/feed.xml", "ecosystem:Maven", "runtime:java"),
  ecosystemFeed("Dart news", "https://dart.dev/blog/feed.xml", "ecosystem:Pub", "runtime:dart"),
  ecosystemFeed("Flutter blog", "https://medium.com/feed/flutter", "ecosystem:Pub", "runtime:dart"),
  ecosystemFeed(
    "Elixir blog",
    "https://elixir-lang.org/atom.xml",
    "ecosystem:Hex",
    "runtime:elixir"
  ),
  ecosystemFeed("Docker blog", "https://www.docker.com/blog/feed/", "docker"),
  ecosystemFeed(
    "GitHub changelog",
    "https://github.blog/changelog/feed/",
    "github",
    "ecosystem:GitHub Actions"
  ),
];

export const CURATED_SOURCES: CuratedSource[] = [
  ...PLATFORM_SOURCES,
  ...RUNTIME_SOURCES,
  ...ECOSYSTEM_SOURCES,
];
