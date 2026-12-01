# Contract backends (D-56)

The same small backend in three languages, each with only its standard
library. `test/browser/backends.spec.mjs` runs one Kadam site
(`test/fixtures/backend-site`) against each of them.

Each one, started as `<run> <port> <site folder>`:

- serves the built site's files;
- `POST /session` signs in: it sets a session cookie (`sid`) and a CSRF cookie (`csrftoken`);
- `GET /api/products` answers 401 without the session cookie;
- `POST /api/orders` answers 401 without the session, 403 when the
  `X-CSRFToken` header is not the token it gave, and 201 otherwise;
- `GET /api/last-order` returns the last order it took, for the test to read.

It prints `ready` when it is listening.
