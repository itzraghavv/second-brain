/* global console */
// Looks for server secrets in everything a browser can download: the web app's scripts and
// ready-made pages, and the extension. Run it after `pnpm build`.
//
// It searches for the names of the secrets, for their values if they are set, and for
// anything shaped like a Supabase, Google or OpenAI key. Names alone wouldn't be enough: a bundler
// can put in the value and leave the name out.
import { existsSync, globSync, readFileSync, statSync } from "node:fs";
import { env, exit, loadEnvFile } from "node:process";

const SECRETS = [
  "SUPABASE_SECRET_KEY",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
  "RERANK_API_KEY",
  "WORKER_SECRET",
];

const KEY_SHAPES = [
  { what: "a Supabase secret key", shape: /sb_secret_[\w-]{10,}/ },
  { what: "a Google key", shape: /\bAIza[\w-]{35}/ },
  { what: "an OpenAI key", shape: /\bsk-[\w-]{20,}/ },
  // The older service_role key: a token whose middle part holds "role":"service_role".
  // Base64 has three forms of that text, depending on where it starts.
  {
    what: "a Supabase service_role key",
    shape:
      /eyJ[\w-]+\.[\w-]*(?:InNlcnZpY2Vfcm9sZSI|JzZXJ2aWNlX3JvbGUi|ic2VydmljZV9yb2xlI)[\w-]*\./,
  },
];

const BUILDS = [
  { what: "web scripts", files: "apps/web/.next/static/**" },
  {
    what: "web pages made by the build",
    files: "apps/web/.next/server/app/**/*.{html,rsc,meta,body}",
  },
  { what: "extension", files: "apps/extension/.output/**" },
];

const envFile = "apps/web/.env.local";
if (existsSync(envFile)) loadEnvFile(envFile);

const problems = [];
for (const { what, files } of BUILDS) {
  const paths = globSync(files).filter((path) => statSync(path).isFile());
  // A check that looked at nothing must not pass.
  if (paths.length === 0) problems.push(`No ${what} found at ${files}.`);
  for (const path of paths) {
    for (const found of secretsIn(readFileSync(path, "utf8"))) {
      problems.push(`${path} contains ${found}.`);
    }
  }
  console.log(`Checked ${paths.length} files: ${what}`);
}

if (problems.length > 0) {
  console.error(`\n${problems.join("\n")}`);
  exit(1);
}
const known = SECRETS.filter((name) => env[name]);
console.log(
  known.length === SECRETS.length
    ? "No server secret in them, by name, value or shape."
    : `No server secret in them. Only names and shapes were checked for ${SECRETS.filter((name) => !env[name]).join(", ")}, which aren't set.`,
);

/** Says what was found, but never prints a secret. */
function secretsIn(text) {
  return [
    ...SECRETS.filter((name) => text.includes(name)).map(
      (name) => `the name ${name}`,
    ),
    ...SECRETS.filter((name) => env[name] && text.includes(env[name])).map(
      (name) => `the value of ${name}`,
    ),
    ...KEY_SHAPES.filter(({ shape }) => shape.test(text)).map(
      ({ what }) => what,
    ),
  ];
}
