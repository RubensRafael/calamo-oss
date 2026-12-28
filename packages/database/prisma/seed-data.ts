/**
 * Data seed phase. Run after `db:seed` and after the hawk server is up.
 * Logs in as the seed admin and calls the dynamic API to insert fixture rows
 * and fire a batch of action runs — those runs flow through the engine and
 * land in MongoDB as run logs, so the /logs page has data immediately.
 */

import "dotenv/config";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  IDS,
  IDS2,
  PROJECT_SLUG,
  PROJECT2_SLUG,
} from "./seed-constants";

const API_URL = "http://localhost:3001";
const READY_TIMEOUT_MS = 15_000;
const READY_INTERVAL_MS = 500;
// UUID that doesn't exist in the DB — used to generate consumer_error logs.
const MISSING_UUID = "00000000-0000-4000-8000-000000000000";

// Run tokens live 60s; renew a few seconds early.
const RUN_TOKEN_REFRESH_MS = 45_000;

interface CachedRunToken {
  token: string;
  mintedAt: number;
}

const runTokens = new Map<string, CachedRunToken>();

interface CreatedRow {
  id: string;
  [key: string]: unknown;
}

async function waitForServer(): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (res.status >= 200 && res.status < 500) return;
    } catch {
      // Connection refused — keep polling.
    }
    await new Promise((resolve) => setTimeout(resolve, READY_INTERVAL_MS));
  }
  throw new Error(
    `Server at ${API_URL} did not become ready within ${READY_TIMEOUT_MS}ms`,
  );
}

/** Returns the session cookie ("name=value") set by the login response. */
async function login(): Promise<string> {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(
      `Login failed: ${res.status} ${await res.text().catch(() => "")}`,
    );
  }
  const cookie = res.headers.getSetCookie()[0]?.split(";")[0];
  if (!cookie) throw new Error("Login did not set a session cookie");
  return cookie;
}

const PROJECT_IDS: Record<string, string> = {
  [PROJECT_SLUG]: IDS.project,
  [PROJECT2_SLUG]: IDS2.project,
};

// The dynamic API does not accept the session cookie, so mint the short-lived
// run token the dashboard uses (authType stays "dashboard").
async function runTokenFor(
  session: string,
  projectSlug: string,
): Promise<string> {
  const cached = runTokens.get(projectSlug);
  if (cached && Date.now() - cached.mintedAt < RUN_TOKEN_REFRESH_MS) {
    return cached.token;
  }
  const res = await fetch(
    `${API_URL}/projects/${PROJECT_IDS[projectSlug]}/run-token`,
    { method: "POST", headers: { Cookie: session } },
  );
  if (!res.ok) {
    throw new Error(
      `Run token failed: ${res.status} ${await res.text().catch(() => "")}`,
    );
  }
  const { token } = (await res.json()) as { token: string };
  runTokens.set(projectSlug, { token, mintedAt: Date.now() });
  return token;
}

async function call(
  session: string,
  projectSlug: string,
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<CreatedRow> {
  // Subdomain routing: the slug travels in the x-project-slug header (the
  // PROJECT_SLUG_HEADER hawk trusts), so the seed needs no *.localhost DNS.
  const res = await fetch(`${API_URL}/api${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${await runTokenFor(session, projectSlug)}`,
      "x-project-slug": projectSlug,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    throw new Error(
      `${method} ${path} → ${res.status}: ${await res.text().catch(() => "")}`,
    );
  }
  const envelope = (await res.json()) as { data: CreatedRow };
  return envelope.data;
}

// Same as call() but swallows errors — used for intentional failures that
// produce consumer_error logs without aborting the seed.
async function run(
  session: string,
  projectSlug: string,
  method: string,
  path: string,
  body?: Record<string, unknown>,
): Promise<void> {
  try {
    await call(session, projectSlug, method, path, body);
  } catch {
    // Swallowed — the engine still records the run log (consumer_error).
  }
}

async function main() {
  console.log(`⏳ Waiting for hawk at ${API_URL} ...`);
  await waitForServer();

  console.log(`🔑 Logging in as ${ADMIN_EMAIL} ...`);
  const session = await login();

  console.log("🌱 Inserting fixture rows via the dynamic API ...");

  // ── Customers: 65 rows so pagination (50/page) is exercisable ─────────────
  const customerNames = [
    "Jane Acme", "Bob Smith", "Carol Jones", "David Lee", "Eva Martinez",
    "Frank Brown", "Grace Wilson", "Henry Taylor", "Iris Anderson", "Jack Thomas",
    "Karen White", "Liam Harris", "Mia Jackson", "Noah Martin", "Olivia Garcia",
    "Paul Robinson", "Quinn Lewis", "Rachel Clark", "Sam Walker", "Tina Hall",
    "Ursula Allen", "Victor Young", "Wendy King", "Xander Wright", "Yara Scott",
    "Zoe Green", "Aaron Adams", "Bella Baker", "Carlos Gonzalez", "Diana Nelson",
    "Edward Carter", "Fiona Mitchell", "George Perez", "Hannah Roberts", "Ian Turner",
    "Julia Phillips", "Kevin Campbell", "Laura Parker", "Mike Evans", "Nina Edwards",
    "Oscar Collins", "Petra Stewart", "Quintin Sanchez", "Rosa Morris", "Steve Rogers",
    "Tara Reed", "Ugo Cook", "Vera Morgan", "Walter Bell", "Xena Murphy",
    "Yolanda Bailey", "Zack Rivera", "Amanda Cooper", "Brian Richardson", "Cathy Cox",
    "Derek Howard", "Elena Ward", "Felix Torres", "Gina Peterson", "Hugo Gray",
    "Isabela Ramirez", "Joel James", "Kate Watson", "Luis Brooks", "Monica Kelly",
  ];
  const customers: CreatedRow[] = [];
  for (let i = 0; i < customerNames.length; i++) {
    const fullName = customerNames[i];
    const emailName = fullName.toLowerCase().replace(/\s+/g, ".").replace(/[^a-z.]/g, "");
    const domain = i % 5 === 0 ? "acme.dev" : i % 3 === 0 ? "corp.io" : "example.com";
    const row = await call(session, PROJECT_SLUG, "POST", "/customers", {
      email: `${emailName}.${i}@${domain}`,
      name: fullName,
    });
    customers.push(row);
  }
  const customer = customers[0];

  // ── Products: 30 rows ──────────────────────────────────────────────────────
  const productCatalog = [
    { sku: "SKU-001", name: "Widget Pro", price: 99.99, stock: 25 },
    { sku: "SKU-002", name: "Gadget Basic", price: 19.99, stock: 100 },
    { sku: "SKU-003", name: "Gizmo Max", price: 149.0, stock: 10 },
    { sku: "SKU-004", name: "Doohickey Lite", price: 9.99, stock: 200 },
    { sku: "SKU-005", name: "Thingamajig X", price: 59.5, stock: 50 },
    { sku: "SKU-006", name: "Whatchamacallit", price: 34.0, stock: 75 },
    { sku: "SKU-007", name: "Contraption V2", price: 249.99, stock: 5 },
    { sku: "SKU-008", name: "Apparatus Pro", price: 79.0, stock: 30 },
    { sku: "SKU-009", name: "Module Alpha", price: 12.5, stock: 500 },
    { sku: "SKU-010", name: "Component Beta", price: 22.0, stock: 150 },
    { sku: "SKU-011", name: "Unit Gamma", price: 45.0, stock: 80 },
    { sku: "SKU-012", name: "Pack Delta", price: 8.0, stock: 999 },
    { sku: "SKU-013", name: "Kit Epsilon", price: 199.0, stock: 15 },
    { sku: "SKU-014", name: "Set Zeta", price: 67.5, stock: 40 },
    { sku: "SKU-015", name: "Bundle Eta", price: 130.0, stock: 20 },
    { sku: "SKU-016", name: "Suite Theta", price: 320.0, stock: 8 },
    { sku: "SKU-017", name: "System Iota", price: 89.0, stock: 35 },
    { sku: "SKU-018", name: "Platform Kappa", price: 410.0, stock: 3 },
    { sku: "SKU-019", name: "Engine Lambda", price: 55.0, stock: 60 },
    { sku: "SKU-020", name: "Core Mu", price: 18.0, stock: 120 },
    { sku: "SKU-021", name: "Frame Nu", price: 77.0, stock: 45 },
    { sku: "SKU-022", name: "Shell Xi", price: 29.0, stock: 90 },
    { sku: "SKU-023", name: "Case Omicron", price: 14.0, stock: 300 },
    { sku: "SKU-024", name: "Cover Pi", price: 5.5, stock: 400 },
    { sku: "SKU-025", name: "Guard Rho", price: 11.0, stock: 250 },
    { sku: "SKU-026", name: "Shield Sigma", price: 38.0, stock: 70 },
    { sku: "SKU-027", name: "Armor Tau", price: 95.0, stock: 22 },
    { sku: "SKU-028", name: "Plate Upsilon", price: 160.0, stock: 12 },
    { sku: "SKU-029", name: "Panel Phi", price: 42.0, stock: 55 },
    { sku: "SKU-030", name: "Board Chi", price: 73.0, stock: 38 },
  ];
  const products: CreatedRow[] = [];
  for (const prod of productCatalog) {
    const row = await call(session, PROJECT_SLUG, "POST", "/products", prod);
    products.push(row);
  }
  const product = products[0];

  // ── Orders: one per customer (up to available products) ───────────────────
  const order = await call(session, PROJECT_SLUG, "POST", "/orders", {
    customer_id: customer.id,
    product_id: product.id,
    quantity: 2,
  });
  for (let i = 1; i < Math.min(customers.length, 20); i++) {
    await call(session, PROJECT_SLUG, "POST", "/orders", {
      customer_id: customers[i].id,
      product_id: products[i % products.length].id,
      quantity: 1 + (i % 5),
    });
  }

  // ── Blog project: authors + articles ──────────────────────────────────────
  const authorData = [
    { name: "Alice Prose", email: "alice@blog.io", bio: "Tech writer" },
    { name: "Bruno Code", email: "bruno@blog.io", bio: "Full-stack dev" },
    { name: "Clara Ink", email: "clara@blog.io", bio: "Design thinker" },
  ];
  const authors: CreatedRow[] = [];
  for (const auth of authorData) {
    authors.push(await call(session, PROJECT2_SLUG, "POST", "/authors", auth));
  }
  const articleTopics = [
    "Getting Started", "Advanced Patterns", "Best Practices", "Quick Tips",
    "Deep Dive", "Comparison Guide", "Case Study", "Tutorial",
    "Beginner Guide", "Expert Review", "Tools Roundup", "Architecture Notes",
  ];
  for (let i = 0; i < articleTopics.length; i++) {
    const author = authors[i % authors.length];
    const slug = `${articleTopics[i].toLowerCase().replace(/\s+/g, "-")}-${i}`;
    await call(session, PROJECT2_SLUG, "POST", "/articles", {
      title: articleTopics[i],
      slug,
      content: `Content for ${articleTopics[i]}.`,
      author_id: author.id,
    });
  }

  console.log("▶  Firing action runs to populate run logs ...");
  let runs = 0;

  // ── Project 1: successful GETs ─────────────────────────────────────────

  for (let i = 0; i < 20; i++) {
    await run(session, PROJECT_SLUG, "GET", "/customers");
    await run(session, PROJECT_SLUG, "GET", "/products");
    await run(session, PROJECT_SLUG, "GET", "/orders");
    runs += 3;
  }
  for (let i = 0; i < 10; i++) {
    await run(session, PROJECT_SLUG, "GET", `/customers/${customer.id}`);
    await run(session, PROJECT_SLUG, "GET", `/products/${product.id}`);
    await run(session, PROJECT_SLUG, "GET", `/orders/${order.id}`);
    runs += 3;
  }
  for (let i = 0; i < 5; i++) {
    await run(session, PROJECT_SLUG, "GET", `/customers/${customer.id}/with_orders`);
    await run(session, PROJECT_SLUG, "GET", `/orders/${order.id}/with_customer`);
    runs += 2;
  }

  // ── Project 1: multi-step routes (greet, summary, categorize) ────────

  for (let i = 0; i < 10; i++) {
    await run(session, PROJECT_SLUG, "GET", `/greet?who=user${i}`);
    await run(session, PROJECT_SLUG, "GET", `/customers/${customer.id}/summary`);
    await run(session, PROJECT_SLUG, "GET", `/customers/${customer.id}/category`);
    runs += 3;
  }
  // consumer_error on multi-step routes too
  for (let i = 0; i < 5; i++) {
    await run(session, PROJECT_SLUG, "GET", `/customers/${MISSING_UUID}/summary`);
    await run(session, PROJECT_SLUG, "GET", `/customers/${MISSING_UUID}/category`);
    runs += 2;
  }

  // ── Project 1: echo routes (STR_UPPER step — different ref) ──────────

  for (let i = 0; i < 10; i++) {
    await run(session, PROJECT_SLUG, "GET", `/echo/url/seed-run-${i}`);
    await run(session, PROJECT_SLUG, "GET", `/echo/query?subject=seed-${i}`);
    await run(session, PROJECT_SLUG, "GET", `/echo/combined/slug-${i}?subject=test&x-tag=hdr`);
    runs += 3;
  }

  // ── Project 1: deliberate consumer_error runs ─────────────────────────
  // Non-existent UUID causes DB_GET_ONE_BY_ID to throw NOT_FOUND CommandError.

  for (let i = 0; i < 15; i++) {
    await run(session, PROJECT_SLUG, "GET", `/customers/${MISSING_UUID}`);
    await run(session, PROJECT_SLUG, "GET", `/products/${MISSING_UUID}`);
    await run(session, PROJECT_SLUG, "GET", `/customers/${MISSING_UUID}/with_orders`);
    runs += 3;
  }

  // ── Project 2: blog ───────────────────────────────────────────────────

  for (let i = 0; i < 15; i++) {
    await run(session, PROJECT2_SLUG, "GET", "/authors");
    await run(session, PROJECT2_SLUG, "GET", "/articles");
    runs += 2;
  }
  for (let i = 0; i < 8; i++) {
    await run(session, PROJECT2_SLUG, "GET", "/articles/published");
    await run(session, PROJECT2_SLUG, "GET", `/articles/by_slug?slug=missing-slug-${i}`);
    runs += 2;
  }
  // consumer_error on blog too
  for (let i = 0; i < 8; i++) {
    await run(session, PROJECT2_SLUG, "GET", `/authors/${MISSING_UUID}`);
    await run(session, PROJECT2_SLUG, "GET", `/articles/${MISSING_UUID}/with_author`);
    runs += 2;
  }

  console.log(`   Fired ${runs} action runs.`);
  console.log("✅ Data seed complete.");
  console.log(`   ${customers.length} customers, ${products.length} products, 20 orders`);
  console.log(`   ${authors.length} authors, ${articleTopics.length} articles (blog)`);
  console.log(`   First customer id: ${customer.id}`);
  console.log(`   First product id:  ${product.id}`);
  console.log(`   First order id:    ${order.id}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
