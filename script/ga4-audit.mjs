#!/usr/bin/env node
/**
 * Read-only GA4 property audit.
 *
 * Usage:
 *   $env:GOOGLE_APPLICATION_CREDENTIALS="C:\path\to\ga4-key.json"
 *   node script/ga4-audit.mjs 569410779
 *
 * Or:
 *   node script/ga4-audit.mjs --property 569410779 --credentials C:\path\to\key.json
 *
 * The service-account JSON is read locally and never printed. Output is a JSON
 * report containing only the property settings needed for the GA4 readiness
 * audit. Endpoint failures are collected instead of aborting the run.
 */

import { readFile } from "node:fs/promises";
import { createSign } from "node:crypto";

const API = "https://analyticsadmin.googleapis.com";
const SCOPES = [
  "https://www.googleapis.com/auth/analytics.readonly",
  "https://www.googleapis.com/auth/analytics.manage.users.readonly",
].join(" ");

const EXPECTED_KEY_EVENTS = [
  "sign_up",
  "login",
  "track_play",
  "track_qualified_stream",
  "track_upload",
  "search",
  "share",
  "file_download",
];

const args = process.argv.slice(2);

function flag(name) {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function usage(message) {
  if (message) console.error(`Error: ${message}\n`);
  console.error(
    [
      "Usage:",
      "  node script/ga4-audit.mjs <propertyId> [--credentials <key.json>]",
      "",
      "Credentials may also come from GOOGLE_APPLICATION_CREDENTIALS.",
      "Property ID is the numeric ID from GA4 Admin > Property settings.",
    ].join("\n"),
  );
  process.exit(1);
}

const propertyArg =
  args.find((value) => /^\d+$/.test(value)) ??
  flag("--property") ??
  process.env.GA4_PROPERTY_ID;
const credentialsPath =
  flag("--credentials") ?? process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (!propertyArg) usage("missing GA4 property ID");
if (!/^\d+$/.test(String(propertyArg).replace(/^properties\//, ""))) {
  usage("property ID must be numeric (do not use the G- measurement ID)");
}
if (!credentialsPath) usage("missing service-account JSON path");

const propertyId = String(propertyArg).replace(/^properties\//, "");

function b64url(value) {
  return Buffer.from(value).toString("base64url");
}

async function readCredentials(path) {
  const raw = await readFile(path, "utf8");
  const credentials = JSON.parse(raw);
  if (!credentials.client_email || !credentials.private_key) {
    throw new Error(
      "credentials file is not a service-account key (missing client_email/private_key)",
    );
  }
  return credentials;
}

async function getAccessToken(credentials) {
  const now = Math.floor(Date.now() / 1000);
  const tokenUri = credentials.token_uri || "https://oauth2.googleapis.com/token";
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({
      iss: credentials.client_email,
      scope: SCOPES,
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const unsigned = `${header}.${payload}`;
  const signer = createSign("RSA-SHA256");
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${signer.sign(credentials.private_key).toString("base64url")}`;

  const response = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });

  const text = await response.text();
  if (!response.ok) {
    throw new Error(`token request failed (${response.status}): ${text.slice(0, 500)}`);
  }
  const data = JSON.parse(text);
  if (!data.access_token) throw new Error("token response did not contain access_token");
  return data.access_token;
}

function makeClient(token) {
  async function get(path) {
    const response = await fetch(`${API}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const text = await response.text();
    let body;
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = { raw: text };
    }
    if (!response.ok) {
      const error = new Error(
        `${response.status} ${path}: ${body?.error?.message ?? text.slice(0, 500)}`,
      );
      error.status = response.status;
      error.body = body;
      throw error;
    }
    return body;
  }

  async function safeGet(path) {
    try {
      return { ok: true, data: await get(path) };
    } catch (error) {
      return {
        ok: false,
        error: {
          status: error.status ?? null,
          message: error.message,
        },
      };
    }
  }

  async function listAll(path, key) {
    const items = [];
    let pageToken = "";
    do {
      const query = new URLSearchParams({ pageSize: "200" });
      if (pageToken) query.set("pageToken", pageToken);
      const data = await get(`${path}?${query.toString()}`);
      items.push(...(Array.isArray(data[key]) ? data[key] : []));
      pageToken = data.nextPageToken || "";
    } while (pageToken);
    return items;
  }

  async function safeList(path, key) {
    try {
      return { ok: true, data: await listAll(path, key) };
    } catch (error) {
      return {
        ok: false,
        error: {
          status: error.status ?? null,
          message: error.message,
        },
      };
    }
  }

  return { safeGet, safeList, get };
}

function enabledEnhancedMeasurementToggles(settings) {
  if (!settings) return null;
  const keys = [
    "streamEnabled",
    "scrollsEnabled",
    "outboundClicksEnabled",
    "siteSearchEnabled",
    "videoEngagementEnabled",
    "fileDownloadsEnabled",
    "pageChangesEnabled",
    "formInteractionsEnabled",
  ];
  return keys.filter((key) => settings[key] === true);
}

function summarize(report) {
  const property = report.property.ok ? report.property.data : null;
  const signals = report.googleSignals.ok ? report.googleSignals.data : null;
  const retention = report.dataRetention.ok ? report.dataRetention.data : null;
  const streams = report.dataStreams.ok ? report.dataStreams.data : [];
  const dimensions = report.customDimensions.ok ? report.customDimensions.data : [];
  const metrics = report.customMetrics.ok ? report.customMetrics.data : [];
  const keyEvents = report.keyEvents.ok ? report.keyEvents.data : [];
  const bigQueryLinks = report.bigQueryLinks.ok ? report.bigQueryLinks.data : [];
  const firebaseLinks = report.firebaseLinks.ok ? report.firebaseLinks.data : [];

  const enhanced = streams
    .filter((stream) => stream.type === "WEB_DATA_STREAM")
    .map((stream) => {
      const settings = report.enhancedMeasurement[stream.name];
      const toggles = settings?.ok
        ? enabledEnhancedMeasurementToggles(settings.data)
        : null;
      return {
        stream: stream.name,
        measurementId: stream.webStreamData?.measurementId ?? null,
        defaultUri: stream.webStreamData?.defaultUri ?? null,
        settingsOk: Boolean(settings?.ok),
        enabledToggles: toggles,
      };
    });

  const keyEventNames = keyEvents.map((event) => event.eventName).filter(Boolean);

  return {
    propertyName: property?.displayName ?? null,
    timeZone: property?.timeZone ?? null,
    currencyCode: property?.currencyCode ?? null,
    googleSignalsState: signals?.state ?? null,
    googleSignalsDisabled: signals ? signals.state === "GOOGLE_SIGNALS_DISABLED" : null,
    retention: retention?.eventDataRetention ?? null,
    retentionIs14Months:
      retention ? retention.eventDataRetention === "FOURTEEN_MONTHS" : null,
    webStreams: enhanced,
    enhancedMeasurementOff:
      enhanced.length > 0 && enhanced.every((stream) => stream.enabledToggles?.length === 0)
        ? true
        : enhanced.length > 0 && enhanced.some((stream) => stream.enabledToggles === null)
          ? null
          : false,
    customDimensionCount: dimensions.length,
    customMetricCount: metrics.length,
    keyEventNames,
    missingKeyEvents: EXPECTED_KEY_EVENTS.filter((name) => !keyEventNames.includes(name)),
    firebaseLinkCount: firebaseLinks.length,
    firebaseProjects: firebaseLinks.map((link) => link.project ?? null),
    bigQueryLinkCount: bigQueryLinks.length,
    bigQueryLinks: bigQueryLinks.map((link) => ({
      name: link.name,
      project: link.project ?? null,
      dailyExportEnabled: link.dailyExportEnabled ?? null,
      streamingExportEnabled: link.streamingExportEnabled ?? null,
    })),
  };
}

async function main() {
  const credentials = await readCredentials(credentialsPath);
  const token = await getAccessToken(credentials);
  const client = makeClient(token);

  const base = `/v1beta/properties/${propertyId}`;
  const alpha = `/v1alpha/properties/${propertyId}`;

  const report = {
    generatedAt: new Date().toISOString(),
    propertyId,
    serviceAccount: credentials.client_email,
    property: await client.safeGet(base),
    dataStreams: await client.safeList(`${base}/dataStreams`, "dataStreams"),
    googleSignals: await client.safeGet(`${alpha}/googleSignalsSettings`),
    dataRetention: await client.safeGet(`${base}/dataRetentionSettings`),
    customDimensions: await client.safeList(`${base}/customDimensions`, "customDimensions"),
    customMetrics: await client.safeList(`${base}/customMetrics`, "customMetrics"),
    keyEvents: await client.safeList(`${base}/keyEvents`, "keyEvents"),
    firebaseLinks: await client.safeList(`${base}/firebaseLinks`, "firebaseLinks"),
    bigQueryLinks: await client.safeList(`${alpha}/bigQueryLinks`, "bigQueryLinks"),
    accessBindings: await client.safeList(`${alpha}/accessBindings`, "accessBindings"),
  };

  // Only include the service account's own binding; do not print other users' emails.
  if (report.accessBindings.ok) {
    report.accessBindings.data = report.accessBindings.data.filter(
      (binding) => binding.user === credentials.client_email,
    );
  }

  // Enhanced measurement is only exposed on v1alpha and only for web streams.
  report.enhancedMeasurement = {};
  if (report.dataStreams.ok) {
    for (const stream of report.dataStreams.data) {
      if (stream.type !== "WEB_DATA_STREAM") continue;
      report.enhancedMeasurement[stream.name] = await client.safeGet(
        `/v1alpha/${stream.name}/enhancedMeasurementSettings`,
      );
    }
  }

  report.summary = summarize(report);

  const errors = [];
  for (const [name, value] of Object.entries(report)) {
    if (value && typeof value === "object" && value.ok === false) {
      errors.push({ section: name, ...value.error });
    }
  }
  for (const [stream, value] of Object.entries(report.enhancedMeasurement)) {
    if (value && value.ok === false) {
      errors.push({ section: `enhancedMeasurement:${stream}`, ...value.error });
    }
  }
  report.errors = errors;

  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(`GA4 audit failed: ${error.message}`);
  process.exit(1);
});
