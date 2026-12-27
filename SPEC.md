# Portico Manifest 1.1

Status: draft for review. Licence: Apache 2.0.

A Portico Manifest is a small JSON file that tells an AI assistant, in a
form it can read without guessing:

- **who an app is for**,
- **what it costs**,
- **which checks it passed before going online**, signed by whoever ran them,
- **what it offers and where** (its modules),
- **how to start it** under the right brand,
- **what an agent can do for its user** (actions, §4.1, since 1.1).

A developer, or an AI, should be able to write one in a few seconds.

## 1. Where it lives

```
https://<app>/.well-known/portico.json
```

- It is served as JSON in UTF-8, with `Content-Type: application/json`.
- A page may also point to it with
  `<link rel="portico-manifest" href="https://<app>/.well-known/portico.json">`. This is optional.
- There is no central registry: the manifest lives on the app's own site.
- The address is always at the root of the origin (RFC 8615): one manifest per
  scheme, host and port. A validator given `https://x.example/menu?utm=1` reads
  `https://x.example/.well-known/portico.json`.

## 2. Conventions

- Keys and listed values are in English.
- Free text (`name`, `who`, `desc`) is in the app's language, as given in `lang`.
- Dates are RFC 3339 date-times, such as `2026-12-20T10:00:00Z`.
- URLs are absolute `https://` or `http://` addresses. Relative paths are never used.
- A consumer ignores keys it does not know. A producer does not invent keys at
  the top level: extensions go under a key starting with `x-`.

## 3. Fields

Required: `spec`, `app.name`, `app.url`, and at least one module. Everything else is optional.

| Field | Type | Meaning |
|---|---|---|
| `spec` | `"1.1"` | The version of this specification: `"1.0"` or `"1.1"` (a later `1.x` is read too, §9). |
| `updated` | date-time | When the manifest last changed. |
| `app` | object | The app. |
| `app.name` | string, 1-120 | Its name, as users see it. |
| `app.url` | URL | Its address, the one the manifest is served from. |
| `app.lang` | list of language tags | Languages of the app and of the free text, such as `["it", "en"]`. |
| `for` | object | Who the app is for. |
| `for.who` | string, 1-200 | In plain words, such as "ristoranti con 1-3 sedi". |
| `for.sector` | slug | A lowercase sector slug, such as `restaurants`, `accounting`. |
| `for.region` | list of ISO 3166 codes | Where it is offered, such as `["IT"]` or `["IT-BA"]`. |
| `price` | object | What it costs. |
| `price.model` | listed value | How it is charged (below). |
| `price.from` | object | The lowest price: `amount` (number), `currency` (ISO 4217, such as `EUR`), `every` (`day`, `week`, `month`, `year`). |
| `price.trial_days` | whole number | Free trial length. |
| `brand` | object | For whoever resells the app, not for whoever searches. |
| `brand.activate` | URL | Where a business starts its own copy of the app. |
| `brand.white_label` | boolean | Whether the app can carry the buyer's brand. |
| `brand.publisher` | object | Who publishes it: `name` and an optional `url`. |
| `modules` | list | What the app offers, one entry per thing a user can do. |
| `attestations` | list | Signed statements about the checks run before publishing (§5). |

`price.model` is one of:

| Value | Meaning |
|---|---|
| `free` | No charge. |
| `freemium` | Free, with paid options. |
| `subscription` | A recurring fee. |
| `one_time` | A single payment. |
| `usage` | Paid by use. |
| `quote` | Price on request. |

## 4. Modules

Each module is one thing a user can do, with the address where they do it.
An assistant can send its user straight there.

| Field | Type | Meaning |
|---|---|---|
| `id` | slug | Unique in the manifest, such as `book`. |
| `type` | listed value | What kind of module (below). |
| `url` | URL | The full address of the module. |
| `desc` | string, 1-120 | What it does, for whom, and its limits, such as "tavoli fino a 8 coperti, pranzo e cena". |

`type` is one of `info`, `booking`, `quote`, `order`, `contact`, `catalog`,
`account`, `other`.

A module says where to go. Since 1.1 it can also say how an agent does the
thing for its user (§4.1).

### 4.1 Actions (1.1)

A module may carry an `action`: how an AI agent sends the request on behalf
of its user, after the user has approved it. Everything here is optional: a
1.0 reader ignores `action` and still sends the user to `url`.

| Field | Type | Meaning |
|---|---|---|
| `action.endpoint` | URL | Where the agent sends the request. `https://`, with the same origin as `app.url`: compared as written, in ASCII without white space, scheme and host in any case, the default port optional. No other normalising (an IDN host must be written as `xn--…` in both). |
| `action.method` | `"POST"` | The only value in 1.1. |
| `action.consent` | `"required"` | The only value in 1.1: the agent sends only what its user approved, and says so in the request. |
| `action.docs` | URL | Optional: a page that explains the action to people. |
| `action.input` | object | A small JSON Schema of what to send (below). |

`input` is a JSON Schema with `"type": "object"`, `properties` (1 to 20) and
an optional `required` list of property names. Each property is
`{"type": "string", "maxLength": n}` with `n` from 1 to 5000, an optional
`format` (`email` or `tel`) and an optional `description` (1-200 characters).
Property names are lowercase slugs.

**The request.** `POST` to `endpoint` with `Content-Type: application/json`:

```json
{
  "input": { "description": "Perde acqua dal sifone.", "name": "Anna Bianchi", "email": "anna@example.it" },
  "consent": { "given": true, "at": "2026-12-27T09:30:00Z" },
  "agent": { "name": "Example Assistant" }
}
```

- `consent.given` is `true` only when the user approved this request, with
  these values. `consent.at` is when.
- `agent.name` is optional: the assistant's name, shown to the business.
- An agent never invents values the user did not give.

**The answer** is JSON, with `status`:

| HTTP | `status` | Meaning |
|---|---|---|
| 200 | `received` | Taken. `id` (string), `message` (for the user) and an optional `reply_within_days` (number). |
| 400 | `invalid` | `errors`: a list of `{ "field", "code" }`, `code` one of `missing`, `long`, `invalid`, `contact` (an e-mail or a phone is needed). |
| 403 | `consent_required` | `consent.given` was not `true`. |
| 429 | `busy` | Too many requests. `retry_after` in seconds. |
| 404 | `off` | The action is switched off. Send the user to `url`. |

`GET endpoint` answers `{"action": <the same object as in the manifest>}`,
so an agent can check it before sending.

**OpenAPI.** A site with actions may also serve an OpenAPI 3.1 document that
describes them at `https://<app>/.well-known/portico/openapi.json`, for agent
tools that read OpenAPI.

**For the site.** Treat every request as untrusted text: limit how many come
from one network and to one address, never send the user's text on to
others, and answer people only with fixed texts.

The AI-Ready score (§6) is the same in 1.1.

## 5. Attestations

An attestation says that someone, the attestor, ran a list of checks on one
version of the app, on a date, and signed what they found.

| Field | Type | Meaning |
|---|---|---|
| `issuer` | `https://` URL | The attestor. Its keys are at `<issuer>/.well-known/portico-keys.json`. |
| `kid` | string | Which of the attestor's keys signed. |
| `at` | date-time | When the checks ran. |
| `expires` | date-time | At most 90 days after `at`. |
| `subject` | object | What was checked: `url` (the app), `version` (the attestor's version label), `content_sha256` (§5.3). |
| `checks` | list of listed values | The checks that ran with no serious problem left open (below). |
| `report` | URL | Optional: the attestor's detailed report. |
| `sig` | string | The signature (§5.1). |

`checks` values:

| Value | Check |
|---|---|
| `https` | Served over HTTPS with a valid certificate. |
| `no_secrets` | No keys or passwords found in the published files. |
| `vuln_deps` | Dependencies checked against known vulnerabilities. |
| `sast` | Source code checked by static analysis. |
| `security_headers` | The expected HTTP headers are set. |
| `cookie_consent` | Cookies and trackers wait for the user's consent. |
| `smoke_test` | The main pages and modules were opened and answered. |
| `accessibility` | An automated accessibility check ran. |

A value in the list means "run, with no serious problem left open". The
details are in `report`. A value missing from the list means "not run or not
passed": the manifest does not say which.

### 5.1 Signing

1. Take the attestation object without `sig`.
2. Write it as canonical JSON, by the JSON Canonicalization Scheme (RFC 8785):
   keys sorted, no white space, numbers and strings written the
   ECMAScript way.
3. Sign it as a JWS (RFC 7515) with `alg: EdDSA` (Ed25519) and the `kid` in the
   protected header: `{"alg":"EdDSA","kid":"<kid>"}`.
4. Keep the compact form without the payload ("detached", RFC 7515
   Appendix F): `<header>..<signature>`, both base64url. That is `sig`.

To verify, rebuild the payload from the attestation as served (steps 1-2), put
it between the two dots, and check the signature with the key whose `kid`
matches, from the issuer's key set.

- The protected header has exactly `alg` and `kid`. A header with any other
  parameter (such as `crit` or `b64`) is invalid.
- The header's `kid` equals the attestation's `kid`, and selects the key.
- Every key except `sig` is signed, including any `x-` extension key.
- `test-vectors/canonical/` gives, for sample inputs, the canonical JSON, the
  header and the exact signing input.

### 5.2 Keys

`<issuer>/.well-known/portico-keys.json` is a JSON Web Key Set (RFC 7517) of
`OKP` keys on the `Ed25519` curve, each with a `kid`:

```json
{ "keys": [ { "kty": "OKP", "crv": "Ed25519", "x": "…", "kid": "2026-12", "use": "sig", "alg": "EdDSA" } ] }
```

Keys rotate by adding a new key with a new `kid`. An old key stays in the set
as long as attestations it signed have not expired.

**Any attestor counts.** Whoever publishes a key set at that address can sign.
This specification keeps no list of approved attestors, and a validator shows
who signed rather than judging them.

### 5.3 What an attestation is bound to

- `subject.url` must have the same origin (scheme, host and port) as the site
  the manifest was served from, and `app.url` must have that origin too.
  Path, query and fragment are not compared. An attestation copied onto
  another app does not count there.
- `subject.content_sha256` is the fingerprint of the files published in that
  version. Write one line per file, `<path>\t<sha256 of the file>\n`, with
  paths relative to the site root, `/` as separator and no leading `/`. Sort
  the lines by path (UTF-16 code units). The per-file hashes are SHA-256 in
  lowercase hex. Then take the SHA-256 of the whole text, in lowercase hex.
  `test-vectors/canonical/content-hash.json` is a worked example.
- After `expires`, a validator says "attestation expired". An expired
  attestation is worth no points (§6); it never reads as a problem with the
  app.

## 6. The AI-Ready score

The score runs from 0 to 100. The table is part of this specification, so
that every implementation gives the same number for the same site.

Attestations are worth at most 25 points. A site without a manifest reaches
at most 30. No point depends on any particular platform or attestor.

| Item | Area | What it checks | Points |
|---|---|---|---|
| `manifest_valid` | manifest | A manifest at the well-known address that passes the schema. | 10 |
| `manifest_fresh` | manifest | `spec` is known and `updated` is within the last 90 days. | 5 |
| `manifest_url` | manifest | `app.url` has the origin the manifest was served from. | 5 |
| `content_for` | content | `for.who` and `for.sector` are set. | 5 |
| `content_price` | content | `price` is set and valid. | 5 |
| `content_desc` | content | Every module has a `desc`. | 5 |
| `content_modules` | content | Every module URL answers with 2xx or 3xx. | 5 |
| `page_text` | page | The home page HTML has at least 80 characters of visible text: an assistant cannot read a page drawn only on canvas or built only by JavaScript. | 5 |
| `page_meta` | page | `<title>`, a meta description and `lang` on `<html>`. | 5 |
| `page_structured` | page | Basic schema.org data in JSON-LD, with an `@type`. | 5 |
| `find_https` | findability | The site answers over HTTPS. | 5 |
| `find_robots` | findability | `robots.txt` does not shut out GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, Google-Extended or PerplexityBot from the whole site. No `robots.txt` counts as not shutting out. | 5 |
| `find_sitemap` | findability | `/sitemap.xml` answers, or `robots.txt` has a `Sitemap` line. | 5 |
| `att_signature` | attestations | An attestation verified with its issuer's published key, bound to this URL (§5.3) and lasting at most 90 days. | 10 |
| `att_bound` | attestations | The same attestation is about this app. | 5 |
| `att_fresh` | attestations | It has not expired (an expired attestation scores 0 on all four items). | 5 |
| `att_checks` | attestations | It lists at least 4 different checks. | 5 |
| `fresh_recent` | freshness | `updated`, or the `at` of an attestation that counts for the items above, is within the last 30 days. | 5 |

The attestation items count only attestations that are valid, bound to this
site, on a manifest whose `app.url` is this site, no longer than 90 days and
not expired.
So a signed block copied from another app scores 0 on all four.

Exact rules, so that implementations agree:

- **Manifest validity** is the reference validator's `check()`: the JSON Schema
  plus date-times that parse, absolute `http(s)` URLs and unique module ids.
  The schema alone is a convenience.
- **Dates**: "within the last N days" means not older than N × 24 hours and
  not more than 24 hours in the future.
- **Visible text** (`page_text`): remove `<head>…</head>`, then `<script>`,
  `<style>`, `<noscript>` and `<template>` elements with their content, then
  comments, then every tag, then every entity (`&…;`). Collapse white space to
  one space and trim. At least 80 UTF-16 code units must remain.
- **Meta** (`page_meta`): a non-empty `<title>` and a `<meta>` with
  `name="description"` and a non-empty `content`, in `<head>`, attributes in
  any order; `lang` on `<html>`.
- **Modules** (`content_modules`): the first 20 modules are judged.
- `test-vectors/score/` gives inputs already fetched and the expected points.

Every item a site misses comes with one line on how to fix it.

**What the score measures:** how easily an AI assistant can find, read and
present the app. It does not rate the quality of the service.

## 7. Limits and safety for validators

The reference validator applies these limits, and other validators should
too:

- Manifest and key sets: at most 256 KB each. Pages: at most 2 MB.
- At most 10 seconds per request, and at most 3 redirects.
- At most 20 modules checked.
- At most 10 attestations looked at, and the keys of at most 5 distinct
  issuers fetched, in parallel.
- At most 30 seconds for the whole run.
- Only `http:` and `https:` addresses.

A validator offered as a web service also refuses private and local
addresses. It does not store the addresses it is given or the people who
use it.

Nothing in a manifest is executed. Free text is shown as text.

## 8. What a manifest does not say

- Declared data (who it is for, price, sector) are statements by the app.
  They are not signed.
- An attestation describes technical checks run on a date. It is not a
  guarantee about the app or the business behind it.

<!-- words -->
Wording: validators and attestors say "attestation" and "checks run on <date>".
They never describe an app as "certified", "compliant" or "secure" because of
a manifest or an attestation.
<!-- /words -->

## 9. Versions

`spec` names the version. 1.1 adds actions (§4.1). Versions 1.x add optional fields and listed values:
a 1.0 consumer can read a 1.x manifest. In a manifest whose `spec` is a later
1.x, a listed value the reader does not know is a warning, not an error. A
change that breaks this is 2.0.

The JSON Schema is in `schema/portico.schema.json`. Test vectors shared by
implementations are in `test-vectors/`.
