export type AccessType =
  | "FREE"
  | "SUBSCRIPTION"
  | "LICENSED";

export type AccessFilter =
  | "ALL"
  | AccessType;

export interface ToolCategory {
  id: string;
  name: string;
  slug: string;
}

export type CategoryCatalog =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; categories: ToolCategory[] };

export type CategoryEditorState = {
  status: "loading" | "error" | "empty" | "ready";
  categories: ToolCategory[];
  canAttemptSave: boolean;
  hasValidSelection: boolean;
  message: string | null;
};

export function getCategoryEditorState(
  catalog: CategoryCatalog,
  selectedCategoryId: string,
): CategoryEditorState {
  if (catalog.status === "loading") {
    return {
      status: "loading",
      categories: [],
      canAttemptSave: false,
      hasValidSelection: false,
      message: "Wait for categories to finish loading before saving.",
    };
  }

  if (catalog.status === "error") {
    return {
      status: "error",
      categories: [],
      canAttemptSave: false,
      hasValidSelection: false,
      message: "Retry categories before saving this tool.",
    };
  }

  if (catalog.categories.length === 0) {
    return {
      status: "empty",
      categories: [],
      canAttemptSave: false,
      hasValidSelection: false,
      message: "A category must be available before this tool can be saved.",
    };
  }

  const hasValidSelection = catalog.categories.some(
    ({ id }) => id === selectedCategoryId,
  );

  return {
    status: "ready",
    categories: catalog.categories,
    canAttemptSave: true,
    hasValidSelection,
    message: hasValidSelection
      ? null
      : selectedCategoryId
        ? "The selected category is no longer available. Choose another category."
        : "Select a category.",
  };
}

export interface ToolTag {
  id: string;
  name: string;
  slug: string;
  kind: "DEPARTMENT" | "GENERAL";
}

export interface Tool {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  websiteUrl: string | null;
  accessType: AccessType;
  categoryId: string;
  category: ToolCategory;
  tags: ToolTag[];
  createdAt: string;
  updatedAt: string;
}

export interface CreateToolInput {
  name: string;
  description?: string | null;
  websiteUrl?: string | null;
  accessType: AccessType;
  categoryId: string;
  tagIds?: string[];
}

export const TOOL_LIST_LIMIT = 100;

export type ToolListScope = {
  summary: string;
  limitNotice: string | null;
};

export function getToolListScope(
  loadedCount: number,
  visibleCount: number,
): ToolListScope {
  return {
    summary: `Showing ${visibleCount} of ${loadedCount} loaded tools`,
    limitNotice:
      loadedCount === TOOL_LIST_LIMIT
        ? "This view loads up to 100 of your most recently added tools. Search and filters apply only to these loaded tools."
        : null,
  };
}

export function filterTools(
  tools: Tool[],
  search: string,
  access: AccessFilter,
  categoryId: string,
  departmentIds: string[],
) {
  const term = search.trim().toLowerCase();
  const departments = new Set(departmentIds);
  return tools.filter(
    (tool) =>
      (!term ||
        tool.name.toLowerCase().includes(term) ||
        (tool.description ?? "").toLowerCase().includes(term)) &&
      (access === "ALL" || tool.accessType === access) &&
      (categoryId === "ALL" || tool.categoryId === categoryId) &&
      (departments.size === 0 || tool.tags.some(({ id }) => departments.has(id))),
  );
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set("Accept", "application/json");

  const response = await fetch(path, {
    ...options,
    headers,
    credentials: "same-origin",
    cache: "no-store",
  });

  if (!response.ok) {
    let message = `Request failed (HTTP ${response.status}).`;

    try {
      const body: unknown = await response.json();

      if (body && typeof body === "object") {
        const result = body as {
          message?: unknown;
          error?: unknown;
        };

        if (typeof result.message === "string") {
          message = result.message;
        } else if (Array.isArray(result.message)) {
          message = result.message.join(", ");
        } else if (typeof result.error === "string") {
          message = result.error;
        }
      }
    } catch {
      // Keep the default HTTP error message.
    }

    throw new Error(message);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
