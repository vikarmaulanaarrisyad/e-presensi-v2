/* eslint-disable @typescript-eslint/no-require-imports */
/**
 * Custom Next.js Production Server for cPanel Setup Node.js App (Phusion Passenger / DomaiNesia)
 * Set "Application startup file" in cPanel to: server.js
 */
const { createServer } = require("http");
const next = require("next");

const dev = false;
const hostname = process.env.HOSTNAME || "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app
  .prepare()
  .then(() => {
    const server = createServer(async (req, res) => {
      try {
        await handle(req, res);
      } catch (err) {
        console.error("[E-Presensi Server] Error handling request:", req.url, err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end("Internal Server Error");
        } else if (!res.writableEnded) {
          res.end();
        }
      }
    });

    server.listen(port, (err) => {
      if (err) throw err;
      console.log(`> E-Presensi GTK siap berjalan di http://${hostname}:${port} (mode production)`);
    });

    const shutdown = (signal) => {
      console.log(`> Menerima ${signal}, menutup server E-Presensi dengan aman...`);
      server.close(() => {
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  })
  .catch((err) => {
    console.error("[E-Presensi Server] Gagal memulai aplikasi Next.js:", err);
    process.exit(1);
  });
