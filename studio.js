import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";
import { once } from "node:events";
export async function studio(port = 0, root = "dist") {
  const sizes = JSON.parse(readFileSync(join(root, "sizes.json")));
  let server = createServer((req, res) => {
    try {
      const route = new URL(req.url, "http://localhost");
      if (route.pathname === "/") {
        res.writeHead(302, { location: "/editor/index.html" });
        res.end();
        return;
      }
      const path = route.pathname.slice(1);
      if (!Object.hasOwn(sizes, path)) {
        res.writeHead(404);
        res.end();
        return;
      }
      let { version } = sizes[path];
      if (
        route.searchParams.has("v") &&
        route.searchParams.get("v") !== version
      ) {
        res.writeHead(410);
        res.end();
        return;
      }
      const immutable = version && route.searchParams.get("v") === version;
      const zipped = (req.headers["accept-encoding"] || "")
        .split(/,\s*/)
        .includes("br");
      const type = {
        ".js": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".html": "text/html",
      }[extname(path)];
      const content = readFileSync(join(root, path + (zipped ? ".br" : "")));
      if (zipped) res.setHeader("content-encoding", "br");
      res.writeHead(200, {
        "content-type": type + "; charset=utf-8",
        "content-length": content.length,
        "cache-control": immutable
          ? "public,max-age=31536000,immutable"
          : "no-store",
        vary: "Accept-Encoding",
      });
      res.end(content);
    } catch (err) {
      console.error(err);
      res.writeHead(500);
      res.end();
    }
  });
  server.listen(port, "127.0.0.1");
  await once(server, "listening");
  return {
    url: "http://127.0.0.1:" + server.address().port,
    close: () => {
      server.close();
      server.closeAllConnections();
    },
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let service = await studio(Number(process.env.PORT ?? 8110));
  console.log(service.url);
}
