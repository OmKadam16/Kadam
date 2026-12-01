# Kadam with any backend (D-56)

A built Kadam site is a folder of static files (`dist/`). Your backend serves
that folder, and everything a page says to the backend is JSON over HTTP. So
the backend can be written in anything: Node, Python, Ruby, PHP, Go, Java or
.NET.

## What a page sends

| In the page | The request |
| --- | --- |
| `It loads products from "/api/products".` | `GET /api/products`. The answer is `[...]` or `{ "items": [...] }`. |
| `When clicked, send count, note to "/api/orders".` | `POST /api/orders` with `{"count": 2, "note": "..."}` |
| `When clicked, put count to "/api/cart".` | `PUT` with the same kind of body (`patch` works the same way) |
| `When clicked, delete "/api/cart/7".` | `DELETE`, no body |
| a form with `It sends to "/contact".` | a normal HTML form post, which works without JavaScript too |

After a send, `When it is sent, it shows the thanks note.` and `When sending
fails, it shows the sorry note.` show the answer. The steps written after a
send run only when it worked. Any 2xx answer is a success.

## Login and CSRF

- **Cookies.** Requests carry the site's cookies, so the session your backend
  already uses works with no changes. Serve the pages and the API from the
  same origin, or name a separate API in `kadam.json` (below); its cookies
  are sent too, which needs CORS with credentials on the backend.
- **CSRF.** On every send, Kadam reads the token where frameworks put it and
  sends it in the header each one checks:

  | Token found in | Header sent | Used by |
  | --- | --- | --- |
  | `<meta name="csrf-token">`, or a cookie `CSRF-TOKEN` | `X-CSRF-Token` | Rails, Go (gorilla/csrf) |
  | cookie `csrftoken` | `X-CSRFToken` | Django, Flask-WTF |
  | cookie `XSRF-TOKEN` | `X-XSRF-TOKEN` | Laravel, Spring Security, ASP.NET Core, Express |

- **Signed out.** With `"signIn": "/login/"`, any request answered with 401
  sends people to that page.

## kadam.json

```json
{
  "kadam": "0.3",
  "api": {
    "url": "https://api.example.com",
    "signIn": "/login/",
    "schema": "openapi.json"
  }
}
```

All three settings are optional. `"api": "https://api.example.com"` is short
for the `url`.

- `url`: paths such as `"/orders"` go to this address. Without it, they go to
  the site itself.
- `signIn`: where a 401 answer sends people.
- `schema`: the backend's OpenAPI file. `kadam check` then checks every load
  and send against it: the address, the method, each field the page reads or
  sends, and each type. A field the backend renamed becomes an error
  (`KDM3062`) that lists the fields the backend does have.

## While you work: `kadam dev --api`

```bash
kadam dev --api http://localhost:8000
```

Kadam serves the pages. Everything else (`/api/...`, `/login`, form posts)
goes to your backend, with its method, cookies and body, so login and CSRF
behave the way they will in production.

## Framework notes

Each is the shortest setup. Serve the built `dist/` folder, and put the CSRF
token where the table above says.

- **Express (Node).** `app.use(express.static("dist"))`. For CSRF, set a
  cookie `XSRF-TOKEN` with your token and compare it with the `x-xsrf-token`
  header on POST, PUT, PATCH and DELETE.
- **Flask (Python).** `Flask(__name__, static_folder="dist",
  static_url_path="")`. With Flask-WTF's `CSRFProtect`, set a cookie
  `csrftoken` to `generate_csrf()`; it reads the `X-CSRFToken` header.
- **FastAPI (Python).** `app.mount("/", StaticFiles(directory="dist",
  html=True))` after your API routes. The OpenAPI file is at `/openapi.json`:
  save it into the project as `openapi.json`.
- **Django (Python).** Serve `dist/` as static files (for example with
  WhiteNoise). Django's `csrftoken` cookie and `X-CSRFToken` header work as
  they are. For Django REST framework, `drf-spectacular` writes the OpenAPI
  file.
- **Rails (Ruby).** Put `dist/` in `public/`. Set
  `cookies["CSRF-TOKEN"] = form_authenticity_token`; Rails checks the
  `X-CSRF-Token` header. `rswag` writes the OpenAPI file.
- **Laravel (PHP).** Put `dist/` in `public/`. Laravel sets the `XSRF-TOKEN`
  cookie and accepts `X-XSRF-TOKEN` without any setup.
- **Go.** `http.FileServer(http.Dir("dist"))`. With gorilla/csrf, put
  `csrf.Token(r)` in a cookie named `CSRF-TOKEN`; it checks `X-CSRF-Token`.
- **Spring (Java).** Put `dist/` in `src/main/resources/static`. Use
  `CookieCsrfTokenRepository.withHttpOnlyFalse()` (cookie `XSRF-TOKEN`,
  header `X-XSRF-TOKEN`). springdoc-openapi serves the file at `/v3/api-docs`.
- **ASP.NET Core (.NET).** `app.UseStaticFiles()` with `dist/` as `wwwroot`.
  Set the antiforgery `HeaderName` to `X-XSRF-TOKEN` and write the request
  token to a cookie `XSRF-TOKEN`. Swashbuckle writes `swagger.json`.

## What is tested

`test/browser/backends.spec.mjs` runs one Kadam site against the same small
backend written in Node, Python and Ruby (`test/backends`, standard library
only), in Chrome and in Safari's engine. It covers the redirect to sign in, data
behind a session, a send with the session and the CSRF token, and a send
refused without the token. The other frameworks above follow the same
conventions, but PHP, Go, Java and .NET were not installed where these tests
ran, so those notes are documented, not tested.
