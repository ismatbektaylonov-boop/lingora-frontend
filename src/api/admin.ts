import type { Page } from "./client";

export interface LanguageLevel {
  code: string;
  label: string;
  sortOrder: number;
}

export interface LanguageInput {
  name: string;
  nativeName: string;
  code: string;
  isActive: boolean;
  levels: LanguageLevel[];
}

export type AdminLanguage = LanguageInput & { id: string };

export interface CategoryInput {
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
}

export type AdminCategory = CategoryInput & { id: string };

export interface SceneInput {
  title: string;
  slug?: string;
  description: string | null;
  languageId: string;
  categoryId: string;
  level: string;
  thumbnailUrl: string | null;
  video: { provider: "YOUTUBE"; videoId: string; startMs: number; endMs: number };
  sourceAttribution: string | null;
  rightsConfirmed: boolean;
}

export type SceneStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type SceneTransition = "publish" | "unpublish" | "archive" | "restore";
export type AdminScene = SceneInput & {
  id: string;
  slug: string;
  status: SceneStatus;
  publishedAt: string | null;
};

export interface DialogueInput {
  order: number;
  speaker: string | null;
  startMs: number;
  endMs: number;
  text: string;
  translations: { languageCode: string; text: string }[];
  hint: string | null;
}

export type AdminDialogue = DialogueInput & { id: string; sceneId: string };

export const ADMIN_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

export type TranscriptResult = {
  scene: AdminScene;
  added: number;
  dialogueCount: number;
  warnings: { cue: number; message: string }[];
};

export class AdminApi {
  constructor(
    private readonly request: <T>(path: string, init?: RequestInit) => Promise<T>,
  ) {}

  listLanguages(page: number, signal?: AbortSignal, limit = ADMIN_PAGE_SIZE) {
    return this.list<AdminLanguage>("languages", page, limit, signal);
  }

  createLanguage(input: LanguageInput) {
    return this.write<AdminLanguage>("languages", "POST", input);
  }

  updateLanguage(id: string, input: Omit<LanguageInput, "code">) {
    return this.write<AdminLanguage>(`languages/${encodeURIComponent(id)}`, "PATCH", input);
  }

  listCategories(page: number, signal?: AbortSignal, limit = ADMIN_PAGE_SIZE) {
    return this.list<AdminCategory>("categories", page, limit, signal);
  }

  createCategory(input: CategoryInput) {
    return this.write<AdminCategory>("categories", "POST", input);
  }

  updateCategory(id: string, input: CategoryInput) {
    return this.write<AdminCategory>(`categories/${encodeURIComponent(id)}`, "PATCH", input);
  }

  listScenes(
    page: number,
    filters: { search: string; status: SceneStatus | "" },
    signal?: AbortSignal,
  ) {
    const query = new URLSearchParams({ page: String(page), limit: String(ADMIN_PAGE_SIZE) });
    if (filters.search) query.set("search", filters.search);
    if (filters.status) query.set("status", filters.status);
    return this.request<Page<AdminScene>>(`/admin/scenes?${query}`, { signal });
  }

  getScene(id: string, signal?: AbortSignal) {
    return this.request<AdminScene>(`/admin/scenes/${encodeURIComponent(id)}`, { signal });
  }

  createScene(input: SceneInput) {
    return this.write<AdminScene>("scenes", "POST", input);
  }

  updateScene(id: string, input: SceneInput) {
    return this.write<AdminScene>(`scenes/${encodeURIComponent(id)}`, "PATCH", input);
  }

  transitionScene(id: string, transition: SceneTransition) {
    return this.write<AdminScene>(`scenes/${encodeURIComponent(id)}/${transition}`, "POST");
  }

  previewSceneTranscript(sceneId: string, input: object) {
    return this.write<TranscriptResult>(
      `scenes/${encodeURIComponent(sceneId)}/transcript/preview`, "POST", input,
    );
  }

  importSceneTranscript(sceneId: string, input: object) {
    return this.write<TranscriptResult>(
      `scenes/${encodeURIComponent(sceneId)}/transcript`, "PUT", input,
    );
  }

  listDialogues(sceneId: string, page: number, signal?: AbortSignal, limit = ADMIN_PAGE_SIZE) {
    return this.list<AdminDialogue>(`scenes/${encodeURIComponent(sceneId)}/dialogues`, page, limit, signal);
  }

  createDialogue(sceneId: string, input: DialogueInput) {
    return this.write<AdminDialogue>(`scenes/${encodeURIComponent(sceneId)}/dialogues`, "POST", input);
  }

  updateDialogue(id: string, input: DialogueInput) {
    return this.write<AdminDialogue>(`dialogues/${encodeURIComponent(id)}`, "PATCH", input);
  }

  deleteDialogue(id: string) {
    return this.write<void>(`dialogues/${encodeURIComponent(id)}`, "DELETE");
  }

  reorderDialogues(sceneId: string, dialogueIds: string[]) {
    return this.write<AdminDialogue[]>(
      `scenes/${encodeURIComponent(sceneId)}/dialogues/order`,
      "PUT",
      { dialogueIds },
    );
  }

  loadSceneReferences(signal: AbortSignal) {
    return Promise.all([
      allAdminPages((page) => this.listLanguages(page, signal, MAX_PAGE_SIZE)),
      allAdminPages((page) => this.listCategories(page, signal, MAX_PAGE_SIZE)),
    ]);
  }

  loadSceneDialogues(sceneId: string, signal?: AbortSignal) {
    return allAdminPages((page) => this.listDialogues(sceneId, page, signal, MAX_PAGE_SIZE));
  }

  private list<T>(path: string, page: number, limit: number, signal?: AbortSignal) {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    return this.request<Page<T>>(`/admin/${path}?${query}`, { signal });
  }

  private write<T>(path: string, method: "POST" | "PATCH" | "PUT" | "DELETE", input?: object) {
    return this.request<T>(`/admin/${path}`, {
      method,
      body: input === undefined ? undefined : JSON.stringify(input),
    });
  }
}

async function allAdminPages<T>(load: (page: number) => Promise<Page<T>>) {
  const first = await load(1);
  const items = [...first.items];
  for (let page = 2; page <= first.pagination.totalPages; page += 1) {
    items.push(...(await load(page)).items);
  }
  return items;
}
