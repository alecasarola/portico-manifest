# Portico Manifest

A small JSON file that tells an AI assistant who an app is for, what it
costs, which checks it passed before going online, and how to start it.

The specification is in [SPEC.md](SPEC.md). The JSON Schema is in
[schema/portico.schema.json](schema/portico.schema.json). Examples are in
[examples/](examples/).

## An example

Served at `https://mario.example.it/.well-known/portico.json`:

```json
{
  "spec": "1.0",
  "updated": "2026-12-20T10:00:00Z",
  "app": { "name": "Prenota Da Mario", "url": "https://mario.example.it", "lang": ["it"] },
  "for": { "who": "ristoranti con 1-3 sedi", "sector": "restaurants", "region": ["IT"] },
  "price": { "model": "subscription", "from": { "amount": 29, "currency": "EUR", "every": "month" } },
  "modules": [
    { "id": "book", "type": "booking", "url": "https://mario.example.it/prenota",
      "desc": "tavoli fino a 8 coperti, pranzo e cena" }
  ]
}
```

Add `attestations` when someone runs checks on the app before publishing and
signs the result (SPEC.md §5).

Since 1.1 a module can also carry an `action`: how an AI agent sends the
request for its user, once the user has approved it (SPEC.md §4.1,
`examples/craftsman.json`).

## Check a site

```
npx portico-validate https://mario.example.it
```

```
AI-Ready: 65/100  https://mario.example.it

  manifest      20/20
  content       15/20
  page          10/15
  findability   15/15
  attestations  0/25
  freshness     5/5

To improve:
  [content_desc] +5  Give every module a desc of up to 120 characters…
```

Check a file before publishing it (exit code 1 if it is not valid):

```
npx portico-validate portico.json
```

Add `--json` for machine-readable output.

## Use it as a library

```js
import { check, validate, verify, score } from 'portico-manifest';

check(manifest);                     // { ok, errors: [{ path, message }] }
await validate('https://mario.example.it');  // { total, items, notes, errors }
```

No runtime dependencies. Node 22 or later.

## Become an attestor

1. Generate an Ed25519 key pair and publish the public key at
   `https://<you>/.well-known/portico-keys.json` (SPEC.md §5.2).
2. Run your checks on a published version of an app.
3. Write the attestation, sign it with `sign()` from this package or any JWS
   library (SPEC.md §5.1), and give it to the app to put in its manifest.

Any attestor counts: there is no list of approved attestors.

## Tests

```
npm install
npm run build
npm test
```

`test-vectors/` holds inputs and expected results shared with other
implementations.

## In italiano

Portico Manifest è un file JSON, `/.well-known/portico.json`, che dice a un
assistente AI per chi è un'app, quanto costa, quali controlli ha passato
prima di andare online (firmati da chi li ha eseguiti) e come si attiva col
proprio marchio. `npx portico-validate <indirizzo>` calcola il punteggio
"AI-Ready" da 0 a 100 e dice cosa sistemare. La specifica è aperta (Apache 2.0)
e qualsiasi attestatore che pubblica la propria chiave può firmare.
Dalla 1.1 un modulo può avere un'`action`: come un agente AI invia la
richiesta (un preventivo, una prenotazione) per conto del suo utente, dopo
che l'utente l'ha approvata.

## Licence

Apache License 2.0: see [LICENSE](LICENSE) and [NOTICE](NOTICE).

## Trademark

The Apache 2.0 licence covers the specification and the code. It does not
grant permission to use the name "Portico" or its logos, except to describe
where the format comes from (Apache 2.0, §6). Implementations may say they
"read Portico Manifest 1.0".
