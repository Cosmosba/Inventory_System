import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./utils/env.js";
import { validateOrigin } from "./middleware/validateOrigin.js";
import healthRouter from "./routes/health.js";
import authRouter from "./routes/auth.js";
import usersRouter from "./routes/users.js";
import departmentsRouter from "./routes/departments.js";
import locationsRouter from "./routes/locations.js";
import assetCategoriesRouter from "./routes/assetCategories.js";
import vendorsRouter from "./routes/vendors.js";
import employeesRouter from "./routes/employees.js";
import assetsRouter from "./routes/assets.js";
import stockRouter from "./routes/stock.js";
import purchasesRouter from "./routes/purchases.js";
import assignmentsRouter from "./routes/assignments.js";
import maintenanceRouter from "./routes/maintenance.js";
import importsRouter from "./routes/imports.js";
import reportsRouter from "./routes/reports.js";

const app = express();

// Do not advertise the framework in every response.
app.disable("x-powered-by");

// ---------------------------------------------------------------------------
// CORS — credentialed requests require an explicit origin, never a wildcard.
// Set FRONTEND_ORIGIN in .env for development and production.
// ---------------------------------------------------------------------------
if (env.FRONTEND_ORIGIN) {
  app.use(
    cors({
      origin: env.FRONTEND_ORIGIN,
      credentials: true,
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Content-Type"],
      // Let the frontend read the download filename of exports/templates and
      // the back-off hint of a busy export (both are not CORS-safelisted).
      exposedHeaders: ["Content-Disposition", "Retry-After"],
    })
  );
}

app.use(express.json());
app.use(cookieParser());

// ---------------------------------------------------------------------------
// CSRF protection — centralized Origin validation for all state-changing
// requests (POST, PUT, PATCH, DELETE). Mounted before all route handlers so
// every current and future route is covered automatically.
// GET, HEAD and OPTIONS pass through unconditionally.
// ---------------------------------------------------------------------------
app.use(validateOrigin);

app.use("/api", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/users", usersRouter);
app.use("/api/departments", departmentsRouter);
app.use("/api/locations", locationsRouter);
app.use("/api/asset-categories", assetCategoriesRouter);
app.use("/api/vendors", vendorsRouter);
app.use("/api/employees", employeesRouter);
app.use("/api/assets", assetsRouter);
app.use("/api/stock", stockRouter);
app.use("/api/purchases", purchasesRouter);
app.use("/api/assignments", assignmentsRouter);
app.use("/api/maintenance", maintenanceRouter);
app.use("/api/imports", importsRouter);
app.use("/api/reports", reportsRouter);

app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, message: "Route not found" });
});

// Request-body errors raised by express.json() (body-parser) are client
// errors: malformed JSON, body too large, unsupported charset/encoding. They
// carry a 4xx status and a string `type`. Answer them with that status and a
// fixed message (never the parser's message or the body), and do not log
// them as server faults.
const BODY_ERROR_MESSAGES: Record<string, { code: string; message: string }> = {
  "entity.parse.failed":  { code: "INVALID_JSON",          message: "Request body is not valid JSON." },
  "entity.too.large":     { code: "PAYLOAD_TOO_LARGE",     message: "Request body is too large." },
  "charset.unsupported":  { code: "UNSUPPORTED_ENCODING",  message: "Unsupported request body charset." },
  "encoding.unsupported": { code: "UNSUPPORTED_ENCODING",  message: "Unsupported request body encoding." },
};

function bodyParserClientError(err: unknown): { status: number; code: string; message: string } | null {
  if (typeof err !== "object" || err === null) return null;
  const e = err as { status?: unknown; statusCode?: unknown; type?: unknown; expose?: unknown };
  const status = typeof e.status === "number" ? e.status : typeof e.statusCode === "number" ? e.statusCode : null;
  if (status === null || status < 400 || status > 499 || typeof e.type !== "string" || e.expose === false) return null;
  const known = BODY_ERROR_MESSAGES[e.type];
  return { status, code: known?.code ?? "BAD_REQUEST", message: known?.message ?? "Invalid request body." };
}

app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const clientError = bodyParserClientError(err);
  if (clientError) {
    res.status(clientError.status).json({ success: false, code: clientError.code, message: clientError.message });
    return;
  }
  console.error(err.stack);
  res.status(500).json({ success: false, message: "Internal server error" });
});

export default app;
