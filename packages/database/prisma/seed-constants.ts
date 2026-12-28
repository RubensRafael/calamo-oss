/**
 * Shared constants between the structural seed (`seed.ts`) and the
 * data seed (`seed-data.ts`). Both scripts import from here so IDs,
 * credentials, and slugs stay in lockstep.
 */

export const IDS = {
  adminUser: "seed_user_admin",
  memberUser: "seed_user_member",
  team: "seed_team_acme",
  project: "seed_project_main",
  customersObject: "seed_object_customers",
  productsObject: "seed_object_products",
  ordersObject: "seed_object_orders",
  greetAction: "seed_action_loud_greeting",
  customerSummaryAction: "seed_action_customer_summary",
  customerLookupOptionalAction: "seed_action_customer_lookup_optional",
  searchCustomersByEmailAction: "seed_action_search_customers_by_email",
  findCustomerByEmailAction: "seed_action_find_customer_by_email",
  countCustomersAction: "seed_action_count_customers",
  latestCustomerAction: "seed_action_latest_customer",
  customerWithRecentOrdersAction: "seed_action_customer_with_recent_orders",
  orderWithCustomerAction: "seed_action_order_with_customer",
  categorizeCustomerAction: "seed_action_categorize_customer",
  echoUrlAction: "seed_action_echo_url",
  echoQueryAction: "seed_action_echo_query",
  echoHeaderAction: "seed_action_echo_header",
  echoCombinedAction: "seed_action_echo_combined",
  listCustomersAction: "seed_action_list_customers",
  getCustomerAction: "seed_action_get_customer_by_id",
  createCustomerAction: "seed_action_create_customer",
  updateCustomerAction: "seed_action_update_customer_by_id",
  deleteCustomerAction: "seed_action_delete_customer_by_id",
  listProductsAction: "seed_action_list_products",
  getProductAction: "seed_action_get_product_by_id",
  createProductAction: "seed_action_create_product",
  updateProductAction: "seed_action_update_product_by_id",
  deleteProductAction: "seed_action_delete_product_by_id",
  listOrdersAction: "seed_action_list_orders",
  getOrderAction: "seed_action_get_order_by_id",
  createOrderAction: "seed_action_create_order",
  updateOrderAction: "seed_action_update_order_by_id",
  deleteOrderAction: "seed_action_delete_order_by_id",
  // Multi-step route wrappers used to generate varied run logs in seed-data.
  greetRouteAction: "seed_action_greet_route",
  customerSummaryRouteAction: "seed_action_customer_summary_route",
  categorizeCustomerRouteAction: "seed_action_categorize_customer_route",
  // Stable UUIDs for fixture rows so manual smoke can hit known ids.
  customerRow: "11111111-1111-4111-8111-111111111111",
  productRow: "22222222-2222-4222-8222-222222222222",
  orderRow: "33333333-3333-4333-8333-333333333333",
} as const;

export const IDS2 = {
  project: "seed_project_blog",
  authorsObject: "seed_object_authors",
  articlesObject: "seed_object_articles",
  tagsObject: "seed_object_tags",
  listAuthorsAction: "seed2_action_list_authors",
  getAuthorAction: "seed2_action_get_author_by_id",
  createAuthorAction: "seed2_action_create_author",
  updateAuthorAction: "seed2_action_update_author_by_id",
  deleteAuthorAction: "seed2_action_delete_author_by_id",
  listArticlesAction: "seed2_action_list_articles",
  getArticleAction: "seed2_action_get_article_by_id",
  createArticleAction: "seed2_action_create_article",
  updateArticleAction: "seed2_action_update_article_by_id",
  deleteArticleAction: "seed2_action_delete_article_by_id",
  listTagsAction: "seed2_action_list_tags",
  getTagAction: "seed2_action_get_tag_by_id",
  createTagAction: "seed2_action_create_tag",
  updateTagAction: "seed2_action_update_tag_by_id",
  deleteTagAction: "seed2_action_delete_tag_by_id",
  getArticleBySlugAction: "seed2_action_get_article_by_slug",
  listPublishedArticlesAction: "seed2_action_list_published_articles",
  articleWithAuthorAction: "seed2_action_article_with_author",
} as const;

export const ADMIN_EMAIL = "admin@calamo.dev";
export const ADMIN_PASSWORD = "LocalAdmin123";
export const MEMBER_EMAIL = "member@calamo.dev";
export const MEMBER_PASSWORD = "LocalMember123";
export const TEAM_SLUG = "acme";
export const PROJECT_SLUG = "main";
export const PROJECT2_SLUG = "blog";
export const SCHEMA_NAME = `project_${IDS.project}`;
export const STAGING_SCHEMA_NAME = `project_${IDS.project}_staging`;
export const SCHEMA2_NAME = `project_${IDS2.project}`;
export const STAGING2_SCHEMA_NAME = `project_${IDS2.project}_staging`;
