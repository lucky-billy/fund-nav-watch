import { readFile, stat } from "node:fs/promises";

const root = new URL("../", import.meta.url);

async function assertFile(path) {
  const info = await stat(new URL(path, root));
  if (!info.isFile()) {
    throw new Error(`${path} is not a file`);
  }
}

async function main() {
  await Promise.all([
    assertFile("index.html"),
    assertFile("styles.css"),
    assertFile("app.js"),
    assertFile("server.js"),
  ]);

  const [app, server] = await Promise.all([
    readFile(new URL("app.js", root), "utf8"),
    readFile(new URL("server.js", root), "utf8"),
  ]);

  for (const endpoint of ["/api/search", "/api/fund", "/api/watchlist"]) {
    if (!app.includes(endpoint)) {
      throw new Error(`app.js should call ${endpoint}`);
    }
    if (!server.includes(endpoint)) {
      throw new Error(`server.js should serve ${endpoint}`);
    }
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
