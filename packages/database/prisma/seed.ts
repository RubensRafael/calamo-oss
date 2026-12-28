import "dotenv/config";
import * as bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  IDS,
  IDS2,
  MEMBER_EMAIL,
  MEMBER_PASSWORD,
  PROJECT_SLUG,
  PROJECT2_SLUG,
  SCHEMA_NAME,
  SCHEMA2_NAME,
  STAGING_SCHEMA_NAME,
  STAGING2_SCHEMA_NAME,
  TEAM_SLUG,
} from "./seed-constants";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function resetData() {
  console.log("🧹 Dropping dynamic project schemas...");
  const schemas = await prisma.$queryRaw<{ schema_name: string }[]>`
    SELECT schema_name FROM information_schema.schemata
    WHERE schema_name LIKE 'project\_%' ESCAPE '\'
  `;
  for (const { schema_name } of schemas) {
    await prisma.$executeRawUnsafe(
      `DROP SCHEMA IF EXISTS "${schema_name}" CASCADE`,
    );
  }

  console.log("🧹 Deleting existing rows...");
  await prisma.usageEvent.deleteMany();
  await prisma.project.deleteMany();
  await prisma.teamMember.deleteMany();
  await prisma.team.deleteMany();
  await prisma.user.deleteMany();
  await prisma.adminUser.deleteMany();
}

/**
 * Backfills realistic run usage so the dashboard shows real numbers for every
 * metric. Records come from the API phase (`db:seed:data`), but runs need
 * consumer-source events (`API`/`MCP`/`END_USER`) spread over time — the API
 * phase only produces `DASHBOARD` runs, all stamped "now". We insert directly.
 */
async function seedUsageEvents() {
  console.log("📈 Seeding usage events (runs + timeline)...");
  const now = Date.now();
  const monthStart = new Date(
    Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1),
  );
  const actionIds = [
    IDS.greetAction,
    IDS.customerSummaryAction,
    IDS.searchCustomersByEmailAction,
    IDS.countCustomersAction,
    IDS.latestCustomerAction,
  ];
  // Mostly consumer traffic (counts toward the limit), some owner runs.
  const sourcePool = [
    ...Array<"API">(55).fill("API"),
    ...Array<"MCP">(20).fill("MCP"),
    ...Array<"END_USER">(10).fill("END_USER"),
    ...Array<"DASHBOARD">(12).fill("DASHBOARD"),
    ...Array<"INTERNAL">(3).fill("INTERNAL"),
  ];
  const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];

  const events: {
    teamId: string;
    projectId: string;
    actionId: string;
    source: (typeof sourcePool)[number];
    env: "PROD" | "STAGING";
    occurredAt: Date;
  }[] = [];

  const push = (occurredAt: Date) => {
    if (occurredAt < monthStart) return; // keep the monthly count correct
    events.push({
      teamId: IDS.team,
      projectId: IDS.project,
      actionId: pick(actionIds),
      source: pick(sourcePool),
      env: Math.random() < 0.85 ? "PROD" : "STAGING",
      occurredAt,
    });
  };

  // Dense over the last 24h (drives the hourly timeline chart).
  for (let i = 0; i < 260; i++) {
    push(new Date(now - Math.random() * 24 * 3_600_000));
  }
  // Sparser earlier this month (so the monthly total > the last-24h slice).
  for (let i = 0; i < 200; i++) {
    push(new Date(now - (1 + Math.random() * 21) * 86_400_000));
  }

  // ── Blog project: MCP-heavy, lower overall volume ───────────────────────
  const blogActionIds = [
    IDS2.listArticlesAction,
    IDS2.listPublishedArticlesAction,
    IDS2.getArticleBySlugAction,
    IDS2.articleWithAuthorAction,
    IDS2.listAuthorsAction,
  ];
  const blogSourcePool = [
    ...Array<"MCP">(50).fill("MCP"),
    ...Array<"API">(20).fill("API"),
    ...Array<"END_USER">(15).fill("END_USER"),
    ...Array<"DASHBOARD">(12).fill("DASHBOARD"),
    ...Array<"INTERNAL">(3).fill("INTERNAL"),
  ];

  const pushBlog = (occurredAt: Date) => {
    if (occurredAt < monthStart) return;
    events.push({
      teamId: IDS.team,
      projectId: IDS2.project,
      actionId: pick(blogActionIds),
      source: pick(blogSourcePool),
      env: Math.random() < 0.9 ? "PROD" : "STAGING",
      occurredAt,
    });
  };

  for (let i = 0; i < 80; i++) {
    pushBlog(new Date(now - Math.random() * 24 * 3_600_000));
  }
  for (let i = 0; i < 70; i++) {
    pushBlog(new Date(now - (1 + Math.random() * 21) * 86_400_000));
  }

  await prisma.usageEvent.createMany({ data: events });
  console.log(`   ${events.length} usage events (project 1 + blog)`);
}

async function main() {
  console.log("🌱 Starting seed...");

  await resetData();

  const hashedAdminPassword = await bcrypt.hash(ADMIN_PASSWORD, 10);
  const hashedMemberPassword = await bcrypt.hash(MEMBER_PASSWORD, 10);

  console.log("👤 Creating users...");
  await prisma.user.create({
    data: {
      id: IDS.adminUser,
      firstName: "Admin",
      lastName: "Calamo",
      email: ADMIN_EMAIL,
      password: hashedAdminPassword,
    },
  });

  await prisma.user.create({
    data: {
      id: IDS.memberUser,
      firstName: "Member",
      lastName: "Calamo",
      email: MEMBER_EMAIL,
      password: hashedMemberPassword,
    },
  });

  console.log("👥 Creating team with both users...");
  await prisma.team.create({
    data: {
      id: IDS.team,
      name: "Acme",
      slug: TEAM_SLUG,
      plan: "PRO",
      subscriptionStatus: "ACTIVE",
      members: {
        create: [
          { userId: IDS.adminUser, role: "OWNER" },
          { userId: IDS.memberUser, role: "MEMBER" },
        ],
      },
    },
  });

  console.log("📦 Creating project + physical schema...");
  await prisma.project.create({
    data: {
      id: IDS.project,
      teamId: IDS.team,
      slug: PROJECT_SLUG,
    },
  });
  await prisma.$executeRawUnsafe(
    `CREATE SCHEMA IF NOT EXISTS "${SCHEMA_NAME}"`,
  );
  await prisma.$executeRawUnsafe(
    `CREATE SCHEMA IF NOT EXISTS "${STAGING_SCHEMA_NAME}"`,
  );

  // Per-schema record counter (`_usage`), mirroring `createRecordCounter` in
  // hawk — the standalone seed can't reach the Nest KnexService, so the DDL is
  // inlined. Idempotent so re-seeding doesn't double-seed the row.
  for (const schema of [SCHEMA_NAME, STAGING_SCHEMA_NAME]) {
    await prisma.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "${schema}"."_usage" (row_count BIGINT NOT NULL DEFAULT 0)`,
    );
    await prisma.$executeRawUnsafe(
      `INSERT INTO "${schema}"."_usage" (row_count)
       SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM "${schema}"."_usage")`,
    );
  }

  console.log(
    "📋 Creating sample object: customers (email, name, created_by)...",
  );
  // `created_by` is server-managed: isCreatable=false + isUpdatable=false.
  for (const schema of [SCHEMA_NAME, STAGING_SCHEMA_NAME]) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "${schema}"."customers" (
        id UUID PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        created_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }
  await prisma.objectDefinition.create({
    data: {
      id: IDS.customersObject,
      projectId: IDS.project,
      name: "customer",
      pluralName: "customers",
      singularLabel: "Customer",
      pluralLabel: "Customers",
      fields: {
        create: [
          {
            name: "email",
            label: "Email",
            type: "TEXT",
            isRequired: true,
            isNullable: false,
            isUnique: true,
          },
          {
            name: "name",
            label: "Name",
            type: "TEXT",
            isRequired: true,
            isNullable: false,
          },
          {
            name: "created_by",
            label: "Created by",
            type: "TEXT",
            isVisible: true,
            isCreatable: false,
            isUpdatable: false,
            isRequired: false,
            isNullable: true,
          },
        ],
      },
    },
  });

  console.log("⚡ Creating sample actions...");
  // loud_greeting: takes a name, uppercases it, concatenates with "Hello, ".
  // Exercises STR_UPPER + STR_CONCAT + ref.inputs + ref.outputs.
  await prisma.actionDefinition.create({
    data: {
      id: IDS.greetAction,
      projectId: IDS.project,
      name: "loud_greeting",
      type: "function",
      inputs: [{ name: "who", type: "TEXT" }],
      steps: [
        {
          kind: "command",
          ref: "STR_UPPER",
          args: { value: "ref.inputs.who" },
          output: "loud",
        },
        {
          kind: "command",
          ref: "STR_CONCAT",
          args: { text1: "Hello, ", text2: "ref.outputs.loud" },
          output: "greeting",
        },
      ],
    },
  });

  // Mirrors buildScaffoldActions in apps/hawk/src/modules/objects/scaffolds.ts.
  // Keep in sync manually (seed is a Prisma-only script, can't call the Nest service).

  await prisma.actionDefinition.create({
    data: {
      id: IDS.listCustomersAction,
      projectId: IDS.project,
      name: "list_customers",
      type: "route",
      method: "GET",
      path: "/customers",
      inputs: [],
      steps: [
        {
          kind: "command",
          ref: "DB_LIST",
          args: { object: "customers" },
          output: "rows",
        },
      ],
    },
  });

  await prisma.actionDefinition.create({
    data: {
      id: IDS.getCustomerAction,
      projectId: IDS.project,
      name: "get_customer_by_id",
      type: "route",
      method: "GET",
      path: "/customers/:id",
      inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }],
      steps: [
        {
          kind: "command",
          ref: "DB_GET_ONE_BY_ID",
          args: { object: "customers", id: "ref.inputs.id" },
          output: "row",
        },
      ],
    },
  });

  await prisma.actionDefinition.create({
    data: {
      id: IDS.createCustomerAction,
      projectId: IDS.project,
      name: "create_customer",
      type: "route",
      method: "POST",
      path: "/customers",
      inputs: [{ name: "body", type: "object:customers" }],
      steps: [
        {
          kind: "command",
          ref: "DB_INSERT",
          args: { object: "customers", data: "ref.inputs.body" },
          output: "created",
        },
      ],
    },
  });

  await prisma.actionDefinition.create({
    data: {
      id: IDS.updateCustomerAction,
      projectId: IDS.project,
      name: "update_customer_by_id",
      type: "route",
      method: "PATCH",
      path: "/customers/:id",
      inputs: [
        { name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } },
        { name: "body", type: "partial:customers" },
      ],
      steps: [
        {
          kind: "command",
          ref: "DB_UPDATE",
          args: {
            object: "customers",
            id: "ref.inputs.id",
            data: "ref.inputs.body",
          },
          output: "updated",
        },
      ],
    },
  });

  await prisma.actionDefinition.create({
    data: {
      id: IDS.deleteCustomerAction,
      projectId: IDS.project,
      name: "delete_customer_by_id",
      type: "route",
      method: "DELETE",
      path: "/customers/:id",
      inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }],
      steps: [
        {
          kind: "command",
          ref: "DB_DELETE",
          args: { object: "customers", id: "ref.inputs.id" },
          output: "deleted",
        },
      ],
    },
  });

  console.log(
    "📋 Creating sample object: products (sku, name, price, stock)...",
  );
  for (const schema of [SCHEMA_NAME, STAGING_SCHEMA_NAME]) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "${schema}"."products" (
        id UUID PRIMARY KEY,
        sku TEXT NOT NULL,
        name TEXT NOT NULL,
        price NUMERIC(18, 4) NOT NULL,
        stock NUMERIC(18, 4),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }
  await prisma.objectDefinition.create({
    data: {
      id: IDS.productsObject,
      projectId: IDS.project,
      name: "product",
      pluralName: "products",
      singularLabel: "Product",
      pluralLabel: "Products",
      fields: {
        create: [
          {
            name: "sku",
            label: "SKU",
            type: "TEXT",
            isRequired: true,
            isNullable: false,
          },
          {
            name: "name",
            label: "Name",
            type: "TEXT",
            isRequired: true,
            isNullable: false,
          },
          {
            name: "price",
            label: "Price",
            type: "NUMBER",
            isRequired: true,
            isNullable: false,
            numberDisplayPrecision: 2,
          },
          {
            name: "stock",
            label: "Stock",
            type: "NUMBER",
            isRequired: false,
            isNullable: true,
          },
        ],
      },
    },
  });

  console.log(
    "📋 Creating sample object: orders (customer_id, product_id, quantity, status)...",
  );
  // `status` is server-managed on create (defaults to 'pending') but
  // updatable, so the partial PATCH scaffold can move an order through states.
  for (const schema of [SCHEMA_NAME, STAGING_SCHEMA_NAME]) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "${schema}"."orders" (
        id UUID PRIMARY KEY,
        customer_id UUID NOT NULL,
        product_id UUID NOT NULL,
        CONSTRAINT "orders_customer_id_foreign" FOREIGN KEY (customer_id) REFERENCES "${schema}"."customers"(id) ON DELETE RESTRICT,
        CONSTRAINT "orders_product_id_foreign" FOREIGN KEY (product_id) REFERENCES "${schema}"."products"(id) ON DELETE RESTRICT,
        quantity NUMERIC(18, 4) NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }
  await prisma.objectDefinition.create({
    data: {
      id: IDS.ordersObject,
      projectId: IDS.project,
      name: "order",
      pluralName: "orders",
      singularLabel: "Order",
      pluralLabel: "Orders",
      fields: {
        create: [
          {
            name: "customer_id",
            label: "Customer",
            type: "UUID",
            isRequired: true,
            isNullable: false,
            relatesTo: "customers",
          },
          {
            name: "product_id",
            label: "Product",
            type: "UUID",
            isRequired: true,
            isNullable: false,
            relatesTo: "products",
          },
          {
            name: "quantity",
            label: "Quantity",
            type: "NUMBER",
            isRequired: true,
            isNullable: false,
            numberDisplayPrecision: 0,
          },
          {
            name: "status",
            label: "Status",
            type: "TEXT",
            isRequired: false,
            isNullable: false,
            isCreatable: false,
            isUpdatable: true,
          },
        ],
      },
    },
  });

  console.log("⚡ Creating product + order scaffolds...");
  await prisma.actionDefinition.createMany({
    data: [
      {
        id: IDS.listProductsAction,
        projectId: IDS.project,
        name: "list_products",
        type: "route",
        method: "GET",
        path: "/products",
        inputs: [],
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "products" },
            output: "rows",
          },
        ],
      },
      {
        id: IDS.getProductAction,
        projectId: IDS.project,
        name: "get_product_by_id",
        type: "route",
        method: "GET",
        path: "/products/:id",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: { object: "products", id: "ref.inputs.id" },
            output: "row",
          },
        ],
      },
      {
        id: IDS.createProductAction,
        projectId: IDS.project,
        name: "create_product",
        type: "route",
        method: "POST",
        path: "/products",
        inputs: [{ name: "body", type: "object:products" }],
        steps: [
          {
            kind: "command",
            ref: "DB_INSERT",
            args: { object: "products", data: "ref.inputs.body" },
            output: "created",
          },
        ],
      },
      {
        id: IDS.updateProductAction,
        projectId: IDS.project,
        name: "update_product_by_id",
        type: "route",
        method: "PATCH",
        path: "/products/:id",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
          { name: "body", type: "partial:products" },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "products",
              id: "ref.inputs.id",
              data: "ref.inputs.body",
            },
            output: "updated",
          },
        ],
      },
      {
        id: IDS.deleteProductAction,
        projectId: IDS.project,
        name: "delete_product_by_id",
        type: "route",
        method: "DELETE",
        path: "/products/:id",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_DELETE",
            args: { object: "products", id: "ref.inputs.id" },
            output: "deleted",
          },
        ],
      },
      {
        id: IDS.listOrdersAction,
        projectId: IDS.project,
        name: "list_orders",
        type: "route",
        method: "GET",
        path: "/orders",
        inputs: [],
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: { object: "orders" },
            output: "rows",
          },
        ],
      },
      {
        id: IDS.getOrderAction,
        projectId: IDS.project,
        name: "get_order_by_id",
        type: "route",
        method: "GET",
        path: "/orders/:id",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: { object: "orders", id: "ref.inputs.id" },
            output: "row",
          },
        ],
      },
      {
        id: IDS.createOrderAction,
        projectId: IDS.project,
        name: "create_order",
        type: "route",
        method: "POST",
        path: "/orders",
        inputs: [{ name: "body", type: "object:orders" }],
        steps: [
          {
            kind: "command",
            ref: "DB_INSERT",
            args: { object: "orders", data: "ref.inputs.body" },
            output: "created",
          },
        ],
      },
      {
        id: IDS.updateOrderAction,
        projectId: IDS.project,
        name: "update_order_by_id",
        type: "route",
        method: "PATCH",
        path: "/orders/:id",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
          { name: "body", type: "partial:orders" },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_UPDATE",
            args: {
              object: "orders",
              id: "ref.inputs.id",
              data: "ref.inputs.body",
            },
            output: "updated",
          },
        ],
      },
      {
        id: IDS.deleteOrderAction,
        projectId: IDS.project,
        name: "delete_order_by_id",
        type: "route",
        method: "DELETE",
        path: "/orders/:id",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_DELETE",
            args: { object: "orders", id: "ref.inputs.id" },
            output: "deleted",
          },
        ],
      },
    ],
  });

  // Multi-step function action: pulls a customer by id, then formats a
  // greeting from name + email. Exercises ref.outputs across two commands.
  // The DB_GET_ONE_BY_ID step relies on the default `throwIfMissing: true`,
  // so the canvas tooltip narrows from `NULLABLE<OBJECT_OF customers>` to
  // `OBJECT_OF customers` and ref paths like `row.email` resolve directly.
  await prisma.actionDefinition.create({
    data: {
      id: IDS.customerSummaryAction,
      projectId: IDS.project,
      name: "customer_summary",
      type: "function",
      inputs: [{ name: "id", type: "UUID" }],
      steps: [
        {
          kind: "command",
          ref: "DB_GET_ONE_BY_ID",
          args: { object: "customers", id: "ref.inputs.id" },
          output: "row",
        },
        {
          kind: "command",
          ref: "STR_CONCAT",
          args: { text1: "ref.outputs.row.name", text2: " — " },
          output: "with_dash",
        },
        {
          kind: "command",
          ref: "STR_CONCAT",
          args: {
            text1: "ref.outputs.with_dash",
            text2: "ref.outputs.row.email",
          },
          output: "summary",
        },
      ],
    },
  });

  // Companion to `customer_summary` that explicitly sets
  // `throwIfMissing: false` on its only step. Useful for eyeballing the
  // narrowing behavior side-by-side: tooltip stays `NULLABLE<...>`, ref
  // walks downstream are blocked because the row may be null.
  await prisma.actionDefinition.create({
    data: {
      id: IDS.customerLookupOptionalAction,
      projectId: IDS.project,
      name: "customer_lookup_optional",
      type: "function",
      inputs: [{ name: "id", type: "UUID" }],
      steps: [
        {
          kind: "command",
          ref: "DB_GET_ONE_BY_ID",
          args: { object: "customers", id: "ref.inputs.id" },
          options: { throwIfMissing: false },
          output: "row",
        },
      ],
    },
  });

  // Demo actions that exercise each primitive input source — useful for
  // smoke-testing the Run panel's URL params / Query / Headers groups.
  console.log("⚡ Creating echo demo actions (url / query / header / combined)...");
  await prisma.actionDefinition.createMany({
    data: [
      {
        id: IDS.echoUrlAction,
        projectId: IDS.project,
        name: "echo_url",
        type: "route",
        method: "GET",
        path: "/echo/url/:tag",
        inputs: [
          {
            name: "tag",
            type: "TEXT",
            primitiveSourceConfig: { source: "url", target: "tag" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.tag" },
            output: "loud",
          },
        ],
      },
      {
        id: IDS.echoQueryAction,
        projectId: IDS.project,
        name: "echo_query",
        type: "route",
        method: "GET",
        path: "/echo/query",
        inputs: [
          {
            name: "subject",
            type: "TEXT",
            primitiveSourceConfig: { source: "query", target: "subject" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.subject" },
            output: "loud",
          },
        ],
      },
      {
        id: IDS.echoHeaderAction,
        projectId: IDS.project,
        name: "echo_header",
        type: "route",
        method: "GET",
        path: "/echo/header",
        inputs: [
          {
            name: "auth_user",
            type: "TEXT",
            primitiveSourceConfig: { source: "header", target: "X-Auth-User" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "STR_UPPER",
            args: { value: "ref.inputs.auth_user" },
            output: "loud",
          },
        ],
      },
      {
        id: IDS.echoCombinedAction,
        projectId: IDS.project,
        name: "echo_combined",
        type: "route",
        method: "GET",
        path: "/echo/combined/:slug",
        // Mixes all three primitive sources so the Run panel renders three
        // separate groups (URL parameters / Query / Headers).
        inputs: [
          {
            name: "slug",
            type: "TEXT",
            primitiveSourceConfig: { source: "url", target: "slug" },
          },
          {
            name: "subject",
            type: "TEXT",
            primitiveSourceConfig: { source: "query", target: "subject" },
          },
          {
            name: "auth_user",
            type: "TEXT",
            primitiveSourceConfig: { source: "header", target: "X-Auth-User" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "STR_CONCAT",
            args: { text1: "ref.inputs.slug", text2: " | " },
            output: "with_pipe1",
          },
          {
            kind: "command",
            ref: "STR_CONCAT",
            args: {
              text1: "ref.outputs.with_pipe1",
              text2: "ref.inputs.subject",
            },
            output: "with_subject",
          },
          {
            kind: "command",
            ref: "STR_CONCAT",
            args: { text1: "ref.outputs.with_subject", text2: " | " },
            output: "with_pipe2",
          },
          {
            kind: "command",
            ref: "STR_CONCAT",
            args: {
              text1: "ref.outputs.with_pipe2",
              text2: "ref.inputs.auth_user",
            },
            output: "echoed",
          },
        ],
      },
    ],
  });

  // Demo actions exercising operators, orderBy, DB_FIND_FIRST, DB_COUNT
  // — three route actions to smoke-test in the Run panel.
  console.log("⚡ Creating non-trivial-read demo actions...");
  await prisma.actionDefinition.createMany({
    data: [
      {
        id: IDS.searchCustomersByEmailAction,
        projectId: IDS.project,
        name: "search_customers_by_email",
        type: "route",
        method: "GET",
        path: "/search/customers",
        inputs: [
          {
            name: "q",
            type: "TEXT",
            primitiveSourceConfig: { source: "query", target: "q" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_LIST",
            args: {
              object: "customers",
              where: { email: { contains: "ref.inputs.q" } },
              orderBy: [{ field: "name", direction: "asc" }],
            },
            output: "rows",
          },
        ],
      },
      {
        id: IDS.findCustomerByEmailAction,
        projectId: IDS.project,
        name: "find_customer_by_email",
        type: "route",
        method: "GET",
        path: "/customers/by_email",
        inputs: [
          {
            name: "email",
            type: "TEXT",
            primitiveSourceConfig: { source: "query", target: "email" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_FIND_ONE",
            args: {
              object: "customers",
              where: { email: { eq: "ref.inputs.email" } },
            },
            output: "customer",
          },
        ],
      },
      {
        id: IDS.countCustomersAction,
        projectId: IDS.project,
        name: "count_customers",
        type: "route",
        method: "GET",
        path: "/counts/customers",
        inputs: [],
        steps: [
          {
            kind: "command",
            ref: "DB_COUNT",
            args: { object: "customers" },
            output: "total",
          },
        ],
      },
      {
        id: IDS.latestCustomerAction,
        projectId: IDS.project,
        name: "latest_customer",
        type: "route",
        method: "GET",
        path: "/customers/latest",
        inputs: [],
        steps: [
          {
            kind: "command",
            ref: "DB_FIND_FIRST",
            args: {
              object: "customers",
              orderBy: [{ field: "created_at", direction: "desc" }],
            },
            // throwIfMissing=false so an empty table returns null, not 404.
            options: { throwIfMissing: false },
            output: "row",
          },
        ],
      },
      {
        id: IDS.customerWithRecentOrdersAction,
        projectId: IDS.project,
        name: "customer_with_recent_orders",
        type: "route",
        method: "GET",
        path: "/customers/:id/with_orders",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: {
              object: "customers",
              id: "ref.inputs.id",
              include: [
                {
                  object: "orders",
                  via: "customer_id",
                  as: "recent_orders",
                  limit: 5,
                  orderBy: [{ field: "created_at", direction: "desc" }],
                },
              ],
            },
            output: "customer",
          },
        ],
      },
      {
        id: IDS.orderWithCustomerAction,
        projectId: IDS.project,
        name: "order_with_customer",
        type: "route",
        method: "GET",
        path: "/orders/:id/with_customer",
        inputs: [
          {
            name: "id",
            type: "UUID",
            primitiveSourceConfig: { source: "url", target: "id" },
          },
        ],
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: {
              object: "orders",
              id: "ref.inputs.id",
              include: [
                { object: "customers", via: "customer_id" },
                { object: "products", via: "product_id" },
              ],
            },
            output: "order",
          },
        ],
      },
      {
        id: IDS.categorizeCustomerAction,
        projectId: IDS.project,
        name: "categorize_customer",
        type: "function",
        inputs: [{ name: "id", type: "UUID" }],
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: { object: "customers", id: "ref.inputs.id" },
            output: "customer",
          },
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [
                {
                  kind: "command",
                  ref: "STR_CONTAINS",
                  args: {
                    value: "ref.outputs.customer.email",
                    substring: "@acme.dev",
                  },
                  output: "is_acme",
                },
              ],
              then: [
                {
                  kind: "command",
                  ref: "STR_CONCAT",
                  args: {
                    text1: "Acme employee: ",
                    text2: "ref.outputs.customer.name",
                  },
                  output: "label",
                },
              ],
              else: [
                {
                  kind: "command",
                  ref: "STR_CONCAT",
                  args: {
                    text1: "External customer: ",
                    text2: "ref.outputs.customer.name",
                  },
                  output: "label",
                },
              ],
            },
            output: "category",
          },
        ],
      },
    ],
  });

  console.log("⚡ Creating multi-step route actions (greet, customer_summary, categorize)...");
  await prisma.actionDefinition.createMany({
    data: [
      {
        id: IDS.greetRouteAction,
        projectId: IDS.project,
        name: "greet",
        type: "route",
        method: "GET",
        path: "/greet",
        inputs: [{ name: "who", type: "TEXT", primitiveSourceConfig: { source: "query", target: "who" } }],
        steps: [
          { kind: "command", ref: "STR_UPPER", args: { value: "ref.inputs.who" }, output: "loud" },
          { kind: "command", ref: "STR_CONCAT", args: { text1: "Hello, ", text2: "ref.outputs.loud" }, output: "greeting" },
        ],
      },
      {
        id: IDS.customerSummaryRouteAction,
        projectId: IDS.project,
        name: "customer_summary_route",
        type: "route",
        method: "GET",
        path: "/customers/:id/summary",
        inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }],
        steps: [
          { kind: "command", ref: "DB_GET_ONE_BY_ID", args: { object: "customers", id: "ref.inputs.id" }, output: "row" },
          { kind: "command", ref: "STR_CONCAT", args: { text1: "ref.outputs.row.name", text2: " — " }, output: "with_dash" },
          { kind: "command", ref: "STR_CONCAT", args: { text1: "ref.outputs.with_dash", text2: "ref.outputs.row.email" }, output: "summary" },
        ],
      },
      {
        id: IDS.categorizeCustomerRouteAction,
        projectId: IDS.project,
        name: "categorize_customer_route",
        type: "route",
        method: "GET",
        path: "/customers/:id/category",
        inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }],
        steps: [
          {
            kind: "command",
            ref: "DB_GET_ONE_BY_ID",
            args: { object: "customers", id: "ref.inputs.id" },
            output: "customer",
          },
          {
            kind: "command",
            ref: "IF_ELSE",
            args: {
              condition: [{ kind: "command", ref: "STR_CONTAINS", args: { value: "ref.outputs.customer.email", substring: "@acme.dev" }, output: "is_acme" }],
              then: [{ kind: "command", ref: "STR_CONCAT", args: { text1: "Acme employee: ", text2: "ref.outputs.customer.name" }, output: "label" }],
              else: [{ kind: "command", ref: "STR_CONCAT", args: { text1: "External customer: ", text2: "ref.outputs.customer.name" }, output: "label" }],
            },
            output: "category",
          },
        ],
      },
    ],
  });

  console.log("📢 Publishing all route actions...");
  const routeActions = await prisma.actionDefinition.findMany({
    where: { projectId: IDS.project, type: "route" },
  });
  for (const action of routeActions) {
    const version = await prisma.actionVersion.create({
      data: {
        actionId: action.id,
        steps: action.steps as never,
        inputs: action.inputs as never,
        publishedBy: IDS.adminUser,
      },
    });
    await prisma.actionDefinition.update({
      where: { id: action.id },
      data: { publishedVersionId: version.id },
    });
  }

  // ── Second project: blog / content platform ─────────────────────────────
  console.log("📦 Creating second project (blog) + physical schema...");
  await prisma.project.create({
    data: { id: IDS2.project, teamId: IDS.team, slug: PROJECT2_SLUG },
  });
  for (const schema of [SCHEMA2_NAME, STAGING2_SCHEMA_NAME]) {
    await prisma.$executeRawUnsafe(
      `CREATE SCHEMA IF NOT EXISTS "${schema}"`,
    );
    await prisma.$executeRawUnsafe(
      `CREATE TABLE IF NOT EXISTS "${schema}"."_usage" (row_count BIGINT NOT NULL DEFAULT 0)`,
    );
    await prisma.$executeRawUnsafe(
      `INSERT INTO "${schema}"."_usage" (row_count)
       SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM "${schema}"."_usage")`,
    );
  }

  console.log("📋 Blog: creating objects (authors, articles, tags)...");
  for (const schema of [SCHEMA2_NAME, STAGING2_SCHEMA_NAME]) {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "${schema}"."authors" (
        id UUID PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        bio TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "${schema}"."articles" (
        id UUID PRIMARY KEY,
        title TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        content TEXT,
        published_at TIMESTAMPTZ,
        author_id UUID NOT NULL,
        CONSTRAINT "articles_author_id_foreign" FOREIGN KEY (author_id) REFERENCES "${schema}"."authors"(id) ON DELETE RESTRICT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
    await prisma.$executeRawUnsafe(`
      CREATE TABLE "${schema}"."tags" (
        id UUID PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        color TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `);
  }

  await prisma.objectDefinition.create({
    data: {
      id: IDS2.authorsObject,
      projectId: IDS2.project,
      name: "author",
      pluralName: "authors",
      singularLabel: "Author",
      pluralLabel: "Authors",
      fields: {
        create: [
          { name: "name", label: "Name", type: "TEXT", isRequired: true, isNullable: false },
          { name: "email", label: "Email", type: "TEXT", isRequired: true, isNullable: false, isUnique: true },
          { name: "bio", label: "Bio", type: "TEXT", isRequired: false, isNullable: true },
        ],
      },
    },
  });

  await prisma.objectDefinition.create({
    data: {
      id: IDS2.articlesObject,
      projectId: IDS2.project,
      name: "article",
      pluralName: "articles",
      singularLabel: "Article",
      pluralLabel: "Articles",
      fields: {
        create: [
          { name: "title", label: "Title", type: "TEXT", isRequired: true, isNullable: false },
          { name: "slug", label: "Slug", type: "TEXT", isRequired: true, isNullable: false, isUnique: true },
          { name: "content", label: "Content", type: "TEXT", isRequired: false, isNullable: true },
          { name: "published_at", label: "Published at", type: "DATETIME", isRequired: false, isNullable: true },
          { name: "author_id", label: "Author", type: "UUID", isRequired: true, isNullable: false, relatesTo: "authors" },
        ],
      },
    },
  });

  await prisma.objectDefinition.create({
    data: {
      id: IDS2.tagsObject,
      projectId: IDS2.project,
      name: "tag",
      pluralName: "tags",
      singularLabel: "Tag",
      pluralLabel: "Tags",
      fields: {
        create: [
          { name: "name", label: "Name", type: "TEXT", isRequired: true, isNullable: false, isUnique: true },
          { name: "color", label: "Color", type: "TEXT", isRequired: false, isNullable: true },
        ],
      },
    },
  });

  console.log("⚡ Blog: creating scaffold + custom actions...");
  await prisma.actionDefinition.createMany({
    data: [
      { id: IDS2.listAuthorsAction, projectId: IDS2.project, name: "list_authors", type: "route", method: "GET", path: "/authors", inputs: [], steps: [{ kind: "command", ref: "DB_LIST", args: { object: "authors" }, output: "rows" }] },
      { id: IDS2.getAuthorAction, projectId: IDS2.project, name: "get_author_by_id", type: "route", method: "GET", path: "/authors/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }], steps: [{ kind: "command", ref: "DB_GET_ONE_BY_ID", args: { object: "authors", id: "ref.inputs.id" }, output: "row" }] },
      { id: IDS2.createAuthorAction, projectId: IDS2.project, name: "create_author", type: "route", method: "POST", path: "/authors", inputs: [{ name: "body", type: "object:authors" }], steps: [{ kind: "command", ref: "DB_INSERT", args: { object: "authors", data: "ref.inputs.body" }, output: "created" }] },
      { id: IDS2.updateAuthorAction, projectId: IDS2.project, name: "update_author_by_id", type: "route", method: "PATCH", path: "/authors/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }, { name: "body", type: "partial:authors" }], steps: [{ kind: "command", ref: "DB_UPDATE", args: { object: "authors", id: "ref.inputs.id", data: "ref.inputs.body" }, output: "updated" }] },
      { id: IDS2.deleteAuthorAction, projectId: IDS2.project, name: "delete_author_by_id", type: "route", method: "DELETE", path: "/authors/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }], steps: [{ kind: "command", ref: "DB_DELETE", args: { object: "authors", id: "ref.inputs.id" }, output: "deleted" }] },
      { id: IDS2.listArticlesAction, projectId: IDS2.project, name: "list_articles", type: "route", method: "GET", path: "/articles", inputs: [], steps: [{ kind: "command", ref: "DB_LIST", args: { object: "articles", orderBy: [{ field: "created_at", direction: "desc" }] }, output: "rows" }] },
      { id: IDS2.getArticleAction, projectId: IDS2.project, name: "get_article_by_id", type: "route", method: "GET", path: "/articles/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }], steps: [{ kind: "command", ref: "DB_GET_ONE_BY_ID", args: { object: "articles", id: "ref.inputs.id" }, output: "row" }] },
      { id: IDS2.createArticleAction, projectId: IDS2.project, name: "create_article", type: "route", method: "POST", path: "/articles", inputs: [{ name: "body", type: "object:articles" }], steps: [{ kind: "command", ref: "DB_INSERT", args: { object: "articles", data: "ref.inputs.body" }, output: "created" }] },
      { id: IDS2.updateArticleAction, projectId: IDS2.project, name: "update_article_by_id", type: "route", method: "PATCH", path: "/articles/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }, { name: "body", type: "partial:articles" }], steps: [{ kind: "command", ref: "DB_UPDATE", args: { object: "articles", id: "ref.inputs.id", data: "ref.inputs.body" }, output: "updated" }] },
      { id: IDS2.deleteArticleAction, projectId: IDS2.project, name: "delete_article_by_id", type: "route", method: "DELETE", path: "/articles/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }], steps: [{ kind: "command", ref: "DB_DELETE", args: { object: "articles", id: "ref.inputs.id" }, output: "deleted" }] },
      { id: IDS2.listTagsAction, projectId: IDS2.project, name: "list_tags", type: "route", method: "GET", path: "/tags", inputs: [], steps: [{ kind: "command", ref: "DB_LIST", args: { object: "tags" }, output: "rows" }] },
      { id: IDS2.getTagAction, projectId: IDS2.project, name: "get_tag_by_id", type: "route", method: "GET", path: "/tags/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }], steps: [{ kind: "command", ref: "DB_GET_ONE_BY_ID", args: { object: "tags", id: "ref.inputs.id" }, output: "row" }] },
      { id: IDS2.createTagAction, projectId: IDS2.project, name: "create_tag", type: "route", method: "POST", path: "/tags", inputs: [{ name: "body", type: "object:tags" }], steps: [{ kind: "command", ref: "DB_INSERT", args: { object: "tags", data: "ref.inputs.body" }, output: "created" }] },
      { id: IDS2.updateTagAction, projectId: IDS2.project, name: "update_tag_by_id", type: "route", method: "PATCH", path: "/tags/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }, { name: "body", type: "partial:tags" }], steps: [{ kind: "command", ref: "DB_UPDATE", args: { object: "tags", id: "ref.inputs.id", data: "ref.inputs.body" }, output: "updated" }] },
      { id: IDS2.deleteTagAction, projectId: IDS2.project, name: "delete_tag_by_id", type: "route", method: "DELETE", path: "/tags/:id", inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }], steps: [{ kind: "command", ref: "DB_DELETE", args: { object: "tags", id: "ref.inputs.id" }, output: "deleted" }] },
      {
        id: IDS2.getArticleBySlugAction,
        projectId: IDS2.project,
        name: "get_article_by_slug",
        type: "route", method: "GET", path: "/articles/by_slug",
        inputs: [{ name: "slug", type: "TEXT", primitiveSourceConfig: { source: "query", target: "slug" } }],
        steps: [{ kind: "command", ref: "DB_FIND_ONE", args: { object: "articles", where: { slug: { eq: "ref.inputs.slug" } } }, output: "article" }],
      },
      {
        id: IDS2.listPublishedArticlesAction,
        projectId: IDS2.project,
        name: "list_published_articles",
        type: "route", method: "GET", path: "/articles/published",
        inputs: [],
        steps: [{ kind: "command", ref: "DB_LIST", args: { object: "articles", where: { published_at: { not_null: true } }, orderBy: [{ field: "published_at", direction: "desc" }] }, output: "rows" }],
      },
      {
        id: IDS2.articleWithAuthorAction,
        projectId: IDS2.project,
        name: "article_with_author",
        type: "route", method: "GET", path: "/articles/:id/with_author",
        inputs: [{ name: "id", type: "UUID", primitiveSourceConfig: { source: "url", target: "id" } }],
        steps: [{ kind: "command", ref: "DB_GET_ONE_BY_ID", args: { object: "articles", id: "ref.inputs.id", include: [{ object: "authors", via: "author_id" }] }, output: "article" }],
      },
    ],
  });

  console.log("📢 Blog: publishing all route actions...");
  const blogRouteActions = await prisma.actionDefinition.findMany({
    where: { projectId: IDS2.project, type: "route" },
  });
  for (const action of blogRouteActions) {
    const version = await prisma.actionVersion.create({
      data: { actionId: action.id, steps: action.steps as never, inputs: action.inputs as never, publishedBy: IDS.adminUser },
    });
    await prisma.actionDefinition.update({
      where: { id: action.id },
      data: { publishedVersionId: version.id },
    });
  }

  await prisma.adminUser.create({
    data: {
      email: ADMIN_EMAIL,
      name: "Admin",
      password: await bcrypt.hash(ADMIN_PASSWORD, 10),
    },
  });

  console.log("✅ Structural seed complete.");
  console.log(
    `   Admin: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD} (id: ${IDS.adminUser})`,
  );
  console.log(`   Condor admin: ${ADMIN_EMAIL} / ${ADMIN_PASSWORD}`);
  console.log(
    `   Member: ${MEMBER_EMAIL} / ${MEMBER_PASSWORD} (id: ${IDS.memberUser})`,
  );
  console.log(`   Team: @${TEAM_SLUG} (id: ${IDS.team})`);
  console.log(
    `   Project 1: @${PROJECT_SLUG} (id: ${IDS.project}, schema: ${SCHEMA_NAME})`,
  );
  console.log(
    `   Objects: customers (email, name, created_by) · products (sku, name, price NUMBER, stock NUMBER nullable) · orders (customer_id UUID, product_id UUID, quantity NUMBER, status[server-managed])`,
  );
  console.log(
    `   Actions: loud_greeting · customer_summary · customer_lookup_optional · 5 scaffolds × 3 objects · echo_url|query|header|combined · search_customers_by_email · find_customer_by_email (DB_FIND_ONE) · count_customers · latest_customer · categorize_customer (IF_ELSE demo)`,
  );
  console.log(
    `   Project 2: @${PROJECT2_SLUG} (id: ${IDS2.project}, schema: ${SCHEMA2_NAME})`,
  );
  console.log(
    `   Objects: authors (name, email, bio) · articles (title, slug, content, published_at, author_id) · tags (name, color)`,
  );
  console.log(
    `   Actions: 5 scaffolds × 3 objects · get_article_by_slug · list_published_articles · article_with_author`,
  );
  console.log(
    "   Fixture rows are inserted by `npm run db:seed:data` against the running API.",
  );

  await seedUsageEvents();
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
