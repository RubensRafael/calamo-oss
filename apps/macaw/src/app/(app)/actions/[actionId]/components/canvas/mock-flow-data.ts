import type { ActionInputDto } from "@calamo/shared";
import type { CanvasNode } from "./canvas-tree";

/**
 * Hardcoded `customer_with_recent_orders` action used to preview Layout A
 * with branching and looping while flow-control runtime support hasn't
 * landed yet. The toggle in the editor header swaps the canvas to render
 * this tree instead of the real saved action's steps.
 */

export const DEMO_FLOW_INPUTS: ActionInputDto[] = [
  { name: "id", type: "UUID" },
];

export const DEMO_FLOW_TREE: CanvasNode[] = [
  {
    kind: "step",
    id: "customer",
    order: 1,
    unused: false,
    returnTypeLabel: "OBJECT_OF customers",
    step: {
      kind: "command",
      ref: "DB_GET_ONE_BY_ID",
      output: "customer",
      args: { object: "customers", id: "ref.inputs.id" },
    },
  },
  {
    kind: "step",
    id: "recent_orders",
    order: 2,
    unused: false,
    returnTypeLabel: "LIST_OF orders",
    step: {
      kind: "command",
      ref: "DB_LIST",
      output: "recent_orders",
      args: {
        object: "orders",
        where: { customer_id: { eq: "ref.outputs.customer.id" } },
        orderBy: [{ field: "created_at", direction: "desc" }],
        limit: 5,
      },
    },
  },
  {
    kind: "if",
    id: "tier_check",
    order: 3,
    condition: "is_vip",
    conditionNodes: [
      {
        kind: "step",
        id: "is_vip",
        order: 3,
        unused: false,
        returnTypeLabel: "BOOLEAN",
        step: {
          kind: "command",
          ref: "STR_EQ",
          output: "is_vip",
          args: { left: "ref.outputs.customer.tier", right: "vip" },
        },
      },
    ],
    thenBranch: [
      {
        kind: "step",
        id: "vip_msg",
        order: 4,
        unused: false,
        returnTypeLabel: "TEXT",
        step: {
          kind: "command",
          ref: "STR_CONCAT",
          output: "vip_msg",
          args: { text1: "VIP CUSTOMER ", text2: "ref.outputs.customer.name" },
        },
      },
    ],
    elseBranch: [
      {
        kind: "step",
        id: "regular_msg",
        order: 5,
        unused: false,
        returnTypeLabel: "TEXT",
        step: {
          kind: "command",
          ref: "STR_CONCAT",
          output: "regular_msg",
          args: { text1: "Customer ", text2: "ref.outputs.customer.name" },
        },
      },
    ],
  },
  {
    kind: "for_each",
    id: "order_loop",
    order: 6,
    iteratorVar: "order",
    iterable: "ref.outputs.recent_orders",
    body: [
      {
        kind: "step",
        id: "order_line",
        order: 7,
        unused: true,
        returnTypeLabel: "TEXT",
        step: {
          kind: "command",
          ref: "STR_CONCAT",
          output: "order_line",
          args: { text1: "Order #", text2: "ref.outputs.order.id" },
        },
      },
    ],
  },
  {
    kind: "return",
    id: "return_msg",
    order: 8,
    value: "ref.outputs.vip_msg ?? ref.outputs.regular_msg",
  },
];
