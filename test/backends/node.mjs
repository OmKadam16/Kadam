// D-56 contract backend: Node, standard library only.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";

const [port, site] = process.argv.slice(2);
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript" };
let lastOrder = null;

const cookies = (request) => Object.fromEntries((request.headers.cookie ?? "").split("; ").filter(Boolean).map((part) => part.split("=")));
const json = (response, status, value) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));

createServer((request, response) => {
  const path = new URL(request.url, "http://x").pathname;
  const jar = cookies(request);
  if (request.method === "POST" && path === "/session") {
    response.writeHead(204, { "set-cookie": ["sid=s3cr3t; Path=/; HttpOnly", "csrftoken=tok123; Path=/"] }).end();
    return;
  }
  if (path === "/api/products") {
    if (jar.sid !== "s3cr3t") return json(response, 401, { error: "signed out" });
    return json(response, 200, [{ name: "Apples" }, { name: "Pears" }]);
  }
  if (path === "/api/orders" && request.method === "POST") {
    if (jar.sid !== "s3cr3t") return json(response, 401, { error: "signed out" });
    if (request.headers["x-csrftoken"] !== "tok123") return json(response, 403, { error: "csrf" });
    let body = "";
    request.on("data", (chunk) => (body += chunk));
    request.on("end", () => {
      lastOrder = JSON.parse(body);
      json(response, 201, { ok: true });
    });
    return;
  }
  if (path === "/api/last-order") return lastOrder === null ? json(response, 404, {}) : json(response, 200, lastOrder);
  let file = join(site, decodeURIComponent(path));
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) return response.writeHead(404).end();
  response.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
}).listen(Number(port), "127.0.0.1", () => console.log("ready"));
