import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-zenodo-records";
const VERSION = "0.1.0";
const SUBJECT_KIND = "zenodo.record";
const DEFAULT_API_URL = "https://zenodo.org/api";
const DEFAULT_WEB_URL = "https://zenodo.org";
const DEFAULT_QUERY = "open science";
const DEFAULT_SORT = "mostrecent";

interface Config {
  apiUrl: string;
  webUrl: string;
  query: string;
  sort: string;
  limit: number;
  resourceType?: string;
  license?: string;
  localQuery?: string;
}

interface ZenodoCreator {
  name?: string | null;
  affiliation?: string | null;
  orcid?: string | null;
  [key: string]: unknown;
}

interface ZenodoResourceType {
  title?: string | null;
  type?: string | null;
  subtype?: string | null;
}

interface ZenodoLicense {
  id?: string | null;
  title?: string | null;
  url?: string | null;
}

interface ZenodoMetadata {
  title?: string | null;
  description?: string | null;
  publication_date?: string | null;
  resource_type?: ZenodoResourceType | null;
  creators?: ZenodoCreator[] | null;
  keywords?: string[] | null;
  license?: ZenodoLicense | null;
  version?: string | null;
  language?: string | null;
  access_right?: string | null;
  access_right_category?: string | null;
  communities?: Array<Record<string, unknown>> | null;
  grants?: Array<Record<string, unknown>> | null;
  subjects?: Array<Record<string, unknown>> | null;
  related_identifiers?: Array<Record<string, unknown>> | null;
  [key: string]: unknown;
}

interface ZenodoFile {
  id?: string;
  key?: string;
  size?: number;
  checksum?: string;
  type?: string;
  links?: Record<string, string | null | undefined>;
  [key: string]: unknown;
}

interface ZenodoRecord {
  id?: number | string;
  conceptrecid?: string | null;
  doi?: string | null;
  conceptdoi?: string | null;
  doi_url?: string | null;
  created?: string | null;
  modified?: string | null;
  updated?: string | null;
  metadata?: ZenodoMetadata;
  links?: Record<string, unknown>;
  files?: ZenodoFile[] | null;
  owners?: number[] | null;
  stats?: Record<string, number | null | undefined> | null;
  state?: string | null;
  submitted?: boolean | null;
  [key: string]: unknown;
}

interface ZenodoSearchResponse {
  hits?: {
    total?: number;
    hits?: ZenodoRecord[];
  };
  links?: Record<string, string | null | undefined>;
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeBaseUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).replace(/\/+$/, "");
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readConfig(): Config {
  return {
    apiUrl: normalizeBaseUrl(optionalEnv("ZENODO_API_URL"), DEFAULT_API_URL),
    webUrl: normalizeBaseUrl(optionalEnv("ZENODO_WEB_URL"), DEFAULT_WEB_URL),
    query: optionalEnv("ZENODO_QUERY") ?? DEFAULT_QUERY,
    sort: optionalEnv("ZENODO_SORT") ?? DEFAULT_SORT,
    limit: readPositiveInt(optionalEnv("ZENODO_LIMIT"), 10, 100),
    resourceType: optionalEnv("ZENODO_RESOURCE_TYPE"),
    license: optionalEnv("ZENODO_LICENSE"),
    localQuery: optionalEnv("ZENODO_LOCAL_QUERY"),
  };
}

function normalized(value: string | number | undefined | null, maxLength = 80): string | undefined {
  const label = String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return label ? label.slice(0, maxLength).replace(/-+$/g, "") : undefined;
}

function cleanText(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const cleaned = value
    .replace(/<[^>]*>/g, "")
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/g, (_match, code: string) => String.fromCodePoint(Number.parseInt(code, 10)))
    .replace(/&apos;/g, "'")
    .replace(/&#039;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&ndash;|&mdash;/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || undefined;
}

function recordId(record: ZenodoRecord): string {
  const id = String(record.id ?? "").trim();
  if (!id) throw new Error("Zenodo record is missing id");
  return id;
}

function recordTitle(record: ZenodoRecord): string {
  return cleanText(record.metadata?.title) ?? `Zenodo record ${recordId(record)}`;
}

function recordSubjectId(recordOrId: ZenodoRecord | string | number): string {
  const id = typeof recordOrId === "object" ? recordId(recordOrId) : String(recordOrId).trim();
  if (!id) throw new Error("Zenodo record id is empty");
  return `${SUBJECT_KIND}:${encodeURIComponent(id)}`;
}

function parseRecordSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const decoded = decodeURIComponent(raw).trim();
  if (!decoded || !/^\d+$/.test(decoded)) throw new Error(`expected id '${SUBJECT_KIND}:<record-id>', got '${id}'`);
  return decoded;
}

function toIso(value: string | null | undefined, fallback = new Date().toISOString()): string {
  if (!value) return fallback;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : fallback;
}

function recordWebUrl(config: Pick<Config, "webUrl">, id: string | number): string {
  return `${config.webUrl}/records/${encodeURIComponent(String(id))}`;
}

function recordApiUrl(config: Pick<Config, "apiUrl">, id: string | number): string {
  return `${config.apiUrl}/records/${encodeURIComponent(String(id))}`;
}

function recordKeywords(record: ZenodoRecord): string[] {
  return (record.metadata?.keywords ?? []).map(String).filter(Boolean);
}

function creatorNames(record: ZenodoRecord): string[] {
  return (record.metadata?.creators ?? []).map((creator) => creator.name).filter((value): value is string => Boolean(value));
}

function resourceType(record: ZenodoRecord): string {
  return normalized(record.metadata?.resource_type?.type, 40)?.replace(/-/g, "_") ?? "unknown";
}

function nativeStatus(record: ZenodoRecord): string {
  return resourceType(record);
}

function statusFromRecord(_record: ZenodoRecord): SubjectStatus {
  return "done";
}

function priorityFromRecord(record: ZenodoRecord): number {
  const downloads = Number(record.stats?.downloads ?? 0);
  const views = Number(record.stats?.views ?? 0);
  if (downloads >= 1000 || views >= 10_000) return 2;
  if (record.doi) return 3;
  return 4;
}

function labelsFromRecord(config: Pick<Config, "resourceType" | "license">, record: ZenodoRecord): string[] {
  const labels = new Set<string>(["zenodo", "record", resourceType(record)]);
  labels.add(`resource-type:${resourceType(record)}`);
  const subtype = normalized(record.metadata?.resource_type?.subtype);
  if (subtype) labels.add(`resource-subtype:${subtype}`);
  const license = normalized(record.metadata?.license?.id);
  if (license) labels.add(`license:${license}`);
  if (record.metadata?.access_right) labels.add(`access:${normalized(record.metadata.access_right) ?? "unknown"}`);
  if (record.doi) labels.add("doi");
  for (const keyword of recordKeywords(record).slice(0, 12)) {
    const label = normalized(keyword);
    if (label) labels.add(`keyword:${label}`);
  }
  if (config.resourceType) labels.add(`configured-resource-type:${normalized(config.resourceType) ?? "configured"}`);
  if (config.license) labels.add(`configured-license:${normalized(config.license) ?? "configured"}`);
  return [...labels];
}

function firstStringLink(record: ZenodoRecord, key: string): string | undefined {
  const value = record.links?.[key];
  return typeof value === "string" ? value : undefined;
}

function totalFileSize(record: ZenodoRecord): number {
  return (record.files ?? []).reduce((sum, file) => sum + Number(file.size ?? 0), 0);
}

function subjectFromRecord(config: Pick<Config, "webUrl" | "apiUrl" | "resourceType" | "license">, record: ZenodoRecord, fetchedAt = new Date().toISOString()): Subject {
  const id = recordId(record);
  const createdAt = toIso(record.created, fetchedAt);
  const updatedAt = toIso(record.modified ?? record.updated, createdAt);
  return {
    id: recordSubjectId(record),
    kind: SUBJECT_KIND,
    title: recordTitle(record),
    description: cleanText(record.metadata?.description) ?? `Zenodo record ${recordTitle(record)}`,
    status: statusFromRecord(record),
    created_at: createdAt,
    updated_at: updatedAt,
    labels: labelsFromRecord(config, record),
    assignee: creatorNames(record)[0],
    url: firstStringLink(record, "self_html") ?? recordWebUrl(config, id),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      id,
      conceptrecid: record.conceptrecid,
      doi: record.doi,
      conceptdoi: record.conceptdoi,
      doi_url: record.doi_url,
      title: recordTitle(record),
      publication_date: record.metadata?.publication_date,
      resource_type: record.metadata?.resource_type,
      creators: record.metadata?.creators ?? [],
      creator_names: creatorNames(record),
      keywords: recordKeywords(record),
      license: record.metadata?.license,
      version: record.metadata?.version,
      language: record.metadata?.language,
      access_right: record.metadata?.access_right,
      access_right_category: record.metadata?.access_right_category,
      communities: record.metadata?.communities ?? [],
      grants: record.metadata?.grants ?? [],
      subjects: record.metadata?.subjects ?? [],
      related_identifiers: record.metadata?.related_identifiers ?? [],
      links: record.links ?? {},
      files: record.files ?? [],
      files_count: record.files?.length ?? 0,
      total_file_size: totalFileSize(record),
      stats: record.stats ?? {},
      state: record.state,
      submitted: record.submitted,
      record_url: recordWebUrl(config, id),
      api_url: recordApiUrl(config, id),
      raw: record,
    },
  };
}

function textMatches(value: string | null | undefined, needle: string): boolean {
  return (value ?? "").toLowerCase().includes(needle.toLowerCase());
}

function matchesConfiguredFilters(config: Config, record: ZenodoRecord): boolean {
  if (config.resourceType && !textMatches(record.metadata?.resource_type?.type, config.resourceType)) return false;
  if (config.license && !textMatches(record.metadata?.license?.id, config.license)) return false;
  if (!config.localQuery) return true;
  const needle = config.localQuery.toLowerCase();
  const haystack = [
    recordId(record),
    recordTitle(record),
    cleanText(record.metadata?.description),
    record.doi,
    record.conceptdoi,
    record.metadata?.publication_date,
    record.metadata?.resource_type?.type,
    record.metadata?.resource_type?.subtype,
    record.metadata?.license?.id,
    ...creatorNames(record),
    ...recordKeywords(record),
  ].join(" ").toLowerCase();
  return haystack.includes(needle);
}

function matchesFilters(config: Config, record: ZenodoRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(config, record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((label) => labels.has(label))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((label) => labels.has(label))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function listRecordsUrl(config: Config, page?: string): URL {
  const url = new URL(`${config.apiUrl}/records`);
  url.searchParams.set("q", config.query);
  url.searchParams.set("size", String(config.limit));
  url.searchParams.set("sort", config.sort);
  if (page) url.searchParams.set("page", page);
  return url;
}

function pageFromNext(next: string | null | undefined): string | null {
  if (!next) return null;
  try {
    return new URL(next).searchParams.get("page");
  } catch {
    const match = /[?&]page=(\d+)/.exec(next);
    return match?.[1] ?? null;
  }
}

function recordDetailsUrl(config: Pick<Config, "apiUrl">, id: string | number): URL {
  return new URL(recordApiUrl(config, id));
}

class ZenodoClient {
  constructor(private readonly config: Config) {}

  async requestJson<T>(url: URL): Promise<T> {
    const headers = new Headers();
    headers.set("Accept", "application/json");
    headers.set("User-Agent", `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME})`);
    const response = await fetch(url, { headers });
    const text = await response.text();
    if (!response.ok) throw new Error(`Zenodo API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return JSON.parse(text) as T;
  }

  async list(page?: string): Promise<ZenodoSearchResponse> {
    return this.requestJson<ZenodoSearchResponse>(listRecordsUrl(this.config, page));
  }

  async get(id: string | number): Promise<ZenodoRecord> {
    const record = await this.requestJson<ZenodoRecord>(recordDetailsUrl(this.config, id));
    if (!record.id) throw new Error(`Zenodo record not found: ${id}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: ZenodoClient; config: Config } | null = null;
  const runtime = (): { client: ZenodoClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new ZenodoClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const limit = listLimit(params, config.limit);
      const page = params.cursor && /^\d+$/.test(params.cursor) ? params.cursor : undefined;
      const response = await client.list(page);
      const records = (response.hits?.hits ?? []).filter((record) => matchesFilters(config, record, params)).slice(0, limit);
      return {
        subjects: records.map((record) => subjectFromRecord(config, record)),
        next_cursor: pageFromNext(response.links?.next),
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client, config } = runtime();
      return subjectFromRecord(config, await client.get(parseRecordSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: true,
        native_status_values: ["dataset", "publication", "software", "presentation", "poster", "image", "video", "lesson", "physicalobject", "other", "unknown"],
        status_dispatch_hints: [
          { native_status: "dataset", status: "done" },
          { native_status: "publication", status: "done" },
          { native_status: "software", status: "done" },
          { native_status: "presentation", status: "done" },
          { native_status: "poster", status: "done" },
          { native_status: "image", status: "done" },
          { native_status: "video", status: "done" },
          { native_status: "lesson", status: "done" },
          { native_status: "physicalobject", status: "done" },
          { native_status: "other", status: "done" },
          { native_status: "unknown", status: "done" },
        ],
        custom_fields: ["id", "conceptrecid", "doi", "conceptdoi", "doi_url", "title", "publication_date", "resource_type", "creators", "creator_names", "keywords", "license", "version", "language", "access_right", "access_right_category", "communities", "grants", "subjects", "related_identifiers", "links", "files", "files_count", "total_file_size", "stats", "state", "submitted", "record_url", "api_url", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        const response = await client.list();
        const count = response.hits?.hits?.length ?? 0;
        return count > 0 ? { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null } : { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: "Zenodo record search returned no records" };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  ZenodoClient,
  cleanText,
  creatorNames,
  labelsFromRecord,
  listLimit,
  listRecordsUrl,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  parseRecordSubjectId,
  priorityFromRecord,
  recordApiUrl,
  recordDetailsUrl,
  recordId,
  recordKeywords,
  recordSubjectId,
  recordTitle,
  recordWebUrl,
  resourceType,
  statusFromRecord,
  subjectFromRecord,
  toIso,
  totalFileSize,
  type Config,
  type ZenodoCreator,
  type ZenodoFile,
  type ZenodoLicense,
  type ZenodoMetadata,
  type ZenodoRecord,
  type ZenodoResourceType,
  type ZenodoSearchResponse,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "Zenodo records subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "ZENODO_API_URL", description: `Optional Zenodo API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "ZENODO_WEB_URL", description: `Optional Zenodo web base URL. Defaults to ${DEFAULT_WEB_URL}.`, required: false },
    { name: "ZENODO_QUERY", description: `Optional Zenodo search query. Defaults to ${DEFAULT_QUERY}.`, required: false },
    { name: "ZENODO_SORT", description: `Optional Zenodo sort order. Defaults to ${DEFAULT_SORT}.`, required: false },
    { name: "ZENODO_LIMIT", description: "Optional maximum record count from 1 to 100. Defaults to 10.", required: false },
    { name: "ZENODO_RESOURCE_TYPE", description: "Optional local resource type filter such as dataset, publication, or software.", required: false },
    { name: "ZENODO_LICENSE", description: "Optional local license id filter such as cc-by-4.0.", required: false },
    { name: "ZENODO_LOCAL_QUERY", description: "Optional local text query applied after fetch.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}
