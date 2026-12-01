import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from "vite";

/** Serves the Vercel functions in /api during `vite dev`, so local runs match production. */
function devApi(): Plugin {
  return {
    name: "tessera-dev-api",
    configureServer(server: ViteDevServer) {
      Object.assign(process.env, loadEnv(server.config.mode, process.cwd(), ""));
      server.middlewares.use(async (req, res, next) => {
        const route = req.url?.split("?")[0];
        const file = route === "/api/explain" ? "/server/explain.ts" : route === "/api/room" ? "/server/rooms.ts" : undefined;
        if (!file) return next();
        try {
          const chunks: Buffer[] = [];
          for await (const chunk of req) chunks.push(chunk as Buffer);
          const module = await server.ssrLoadModule(file);
          const handler = (module.handleExplain ?? module.handleRoom) as (request: Request) => Promise<Response>;
          const response = await handler(new Request(`http://localhost${req.url}`, {
            method: req.method,
            headers: { "content-type": "application/json" },
            body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
          }));
          res.statusCode = response.status;
          response.headers.forEach((value, name) => res.setHeader(name, value));
          res.end(Buffer.from(await response.arrayBuffer()));
        } catch (error) {
          next(error);
        }
      });
    },
  };
}

export default defineConfig({ base: "/", worker: { format: "es" }, plugins: [devApi()] });
