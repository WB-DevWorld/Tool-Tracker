import assert from "node:assert/strict";
import { test } from "node:test";
import {
  TOOL_LIST_LIMIT,
  filterTools,
  getCategoryEditorState,
  getToolListScope,
} from "../src/lib/tools.ts";

const finance = { id: "finance" };
const hr = { id: "hr" };
const operations = { id: "operations" };
const tools = [
  {
    name: "Excel",
    description: "Reporting",
    accessType: "SUBSCRIPTION",
    categoryId: "productivity",
    tags: [finance],
  },
  {
    name: "Sheets",
    description: "Reporting",
    accessType: "SUBSCRIPTION",
    categoryId: "productivity",
    tags: [hr],
  },
  {
    name: "Calc",
    description: "Reporting",
    accessType: "FREE",
    categoryId: "productivity",
    tags: [finance],
  },
  {
    name: "Warehouse",
    description: "Reporting",
    accessType: "SUBSCRIPTION",
    categoryId: "productivity",
    tags: [operations],
  },
  {
    name: "Dashboard",
    description: "Reporting",
    accessType: "SUBSCRIPTION",
    categoryId: "other",
    tags: [finance, hr],
  },
  {
    name: "Calendar",
    description: null,
    accessType: "SUBSCRIPTION",
    categoryId: "productivity",
    tags: [hr],
  },
  {
    name: "Notes",
    description: null,
    accessType: "FREE",
    categoryId: "productivity",
    tags: [],
  },
];

test("matches any selected department and combines it with every other filter", () => {
  assert.deepEqual(
    filterTools(tools, " REPORTING ", "SUBSCRIPTION", "productivity", [
      finance.id,
      hr.id,
    ]),
    tools.slice(0, 2),
  );
  assert.deepEqual(filterTools(tools, "", "ALL", "ALL", [operations.id]), [
    tools[3],
  ]);
  assert.deepEqual(filterTools(tools, "Notes", "ALL", "ALL", [finance.id]), []);
});

test("no selected departments keeps tagged and untagged tools eligible", () => {
  assert.deepEqual(filterTools(tools, "", "ALL", "ALL", []), tools);
  assert.deepEqual(filterTools(tools, "", "FREE", "productivity", []), [
    tools[2],
    tools[6],
  ]);
});

test("category editor distinguishes loading, failure, empty, and selectable data", () => {
  assert.deepEqual(getCategoryEditorState({ status: "loading" }, ""), {
    status: "loading",
    categories: [],
    canAttemptSave: false,
    hasValidSelection: false,
    message: "Wait for categories to finish loading before saving.",
  });
  assert.equal(
    getCategoryEditorState({ status: "error" }, "saved-category").message,
    "Retry categories before saving this tool.",
  );
  assert.equal(
    getCategoryEditorState({ status: "ready", categories: [] }, "").status,
    "empty",
  );

  const categories = [
    { id: "productivity", name: "Productivity", slug: "productivity" },
  ];
  assert.deepEqual(
    getCategoryEditorState({ status: "ready", categories }, "productivity"),
    {
      status: "ready",
      categories,
      canAttemptSave: true,
      hasValidSelection: true,
      message: null,
    },
  );
  assert.match(
    getCategoryEditorState({ status: "ready", categories }, "deleted").message,
    /no longer available/i,
  );
});


test("tool list scope explains the server limit without claiming more records exist", () => {
  assert.deepEqual(getToolListScope(TOOL_LIST_LIMIT, 27), {
    summary: "Showing 27 of 100 loaded tools",
    limitNotice:
      "This view loads up to 100 of your most recently added tools. Search and filters apply only to these loaded tools.",
  });
  assert.deepEqual(getToolListScope(99, 27), {
    summary: "Showing 27 of 99 loaded tools",
    limitNotice: null,
  });
});
