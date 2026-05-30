import { describe, expect, it } from "vitest";
import {
  cleanText,
  creatorNames,
  labelsFromRecord,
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
  type ZenodoRecord,
} from "./index";

const config: Config = {
  apiUrl: "https://zenodo.org/api",
  webUrl: "https://zenodo.org",
  query: "open science",
  sort: "mostrecent",
  limit: 10,
};

const record: ZenodoRecord = {
  id: 20446523,
  conceptrecid: "20446522",
  doi: "10.5281/zenodo.20446523",
  conceptdoi: "10.5281/zenodo.20446522",
  doi_url: "https://doi.org/10.5281/zenodo.20446523",
  created: "2026-05-30T22:31:53.105794+00:00",
  modified: "2026-05-30T22:31:53.363093+00:00",
  metadata: {
    title: "Data for &quot;Water mass transformation&quot;",
    description: "<p>Each comprehensive model output file.</p>",
    publication_date: "2026-05-29",
    resource_type: { title: "Dataset", type: "dataset" },
    creators: [{ name: "Pimm, Ciara", affiliation: "Woods Hole Oceanographic Institution", orcid: "0009-0002-5591-0709" }],
    keywords: ["MITgcm", "East Greenland Current"],
    license: { id: "cc-by-4.0" },
    access_right: "open",
    access_right_category: "success",
    language: "eng",
  },
  links: {
    self: "https://zenodo.org/api/records/20446523",
    self_html: "https://zenodo.org/records/20446523",
    doi: "https://doi.org/10.5281/zenodo.20446523",
  },
  files: [
    { key: "output.nc", size: 1024, checksum: "md5:abc" },
    { key: "README.md", size: 256, checksum: "md5:def" },
  ],
  stats: {
    downloads: 12,
    views: 300,
  },
};

describe("Zenodo record helpers", () => {
  it("cleans text and builds ids", () => {
    expect(cleanText("<p>Model &amp; data</p>")).toBe("Model & data");
    expect(recordId(record)).toBe("20446523");
    expect(recordTitle(record)).toBe('Data for "Water mass transformation"');
    expect(recordSubjectId(record)).toBe("zenodo.record:20446523");
    expect(parseRecordSubjectId("zenodo.record:20446523")).toBe("20446523");
    expect(() => parseRecordSubjectId("zenodo.record:not-a-number")).toThrow(/expected id/);
  });

  it("builds API and web URLs", () => {
    expect(listRecordsUrl(config).toString()).toBe("https://zenodo.org/api/records?q=open+science&size=10&sort=mostrecent");
    expect(recordDetailsUrl(config, 20446523).toString()).toBe("https://zenodo.org/api/records/20446523");
    expect(recordApiUrl(config, 20446523)).toBe("https://zenodo.org/api/records/20446523");
    expect(recordWebUrl(config, 20446523)).toBe("https://zenodo.org/records/20446523");
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(config, record, "2026-05-30T23:10:00.000Z");
    expect(subject.id).toBe("zenodo.record:20446523");
    expect(subject.kind).toBe("zenodo.record");
    expect(subject.title).toBe('Data for "Water mass transformation"');
    expect(subject.description).toBe("Each comprehensive model output file.");
    expect(subject.status).toBe("done");
    expect(subject.native_status).toBe("dataset");
    expect(subject.priority).toBe(3);
    expect(subject.assignee).toBe("Pimm, Ciara");
    expect(subject.url).toBe("https://zenodo.org/records/20446523");
    expect(subject.created_at).toBe("2026-05-30T22:31:53.105Z");
    expect(subject.updated_at).toBe("2026-05-30T22:31:53.363Z");
    expect(subject.custom?.files_count).toBe(2);
    expect(subject.custom?.total_file_size).toBe(1280);
  });

  it("formats status, labels, dates, and metadata", () => {
    expect(statusFromRecord(record)).toBe("done");
    expect(resourceType(record)).toBe("dataset");
    expect(nativeStatus(record)).toBe("dataset");
    expect(nativeStatus({ ...record, state: "done" })).toBe("dataset");
    expect(priorityFromRecord(record)).toBe(3);
    expect(priorityFromRecord({ ...record, stats: { views: 11_000 } })).toBe(2);
    expect(recordKeywords(record)).toEqual(["MITgcm", "East Greenland Current"]);
    expect(creatorNames(record)).toEqual(["Pimm, Ciara"]);
    expect(totalFileSize(record)).toBe(1280);
    expect(toIso("2026-05-30T22:31:53.105794+00:00")).toBe("2026-05-30T22:31:53.105Z");
    expect(labelsFromRecord(config, record)).toEqual([
      "zenodo",
      "record",
      "dataset",
      "resource-type:dataset",
      "license:cc-by-4-0",
      "access:open",
      "doi",
      "keyword:mitgcm",
      "keyword:east-greenland-current",
    ]);
  });

  it("filters records", () => {
    expect(matchesConfiguredFilters({ ...config, resourceType: "dataset" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, resourceType: "software" }, record)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, license: "cc-by" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, license: "mit" }, record)).toBe(false);
    expect(matchesConfiguredFilters({ ...config, localQuery: "greenland" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "genomics" }, record)).toBe(false);
    expect(matchesFilters(config, record, { labels_all: ["zenodo", "license:cc-by-4-0"] })).toBe(true);
    expect(matchesFilters(config, record, { labels_any: ["resource-type:software"] })).toBe(false);
  });
});
