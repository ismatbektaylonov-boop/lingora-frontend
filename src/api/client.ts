import { AdminApi } from "./admin";

export interface Pagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface Page<T> {
  items: T[];
  pagination: Pagination;
}

export interface SceneIdentity {
  id: string;
  slug: string;
  title: string;
  language: { code: string; name: string };
  category: { slug: string; name: string };
  level: string;
}

export type CatalogFilters = {
  language?: string;
  category?: string;
  level?: string;
  sort?: "newest" | "popular";
  exclude?: string[];
  limit?: number;
};

export type CatalogLanguage = { code: string; name: string; levels: { code: string; label: string }[] };
export type CatalogCategory = { slug: string; name: string };
export type ProgressStatus = "all" | "in-progress" | "completed";

export interface CatalogScene extends SceneIdentity {
  thumbnailUrl: string | null;
  durationMs: number;
  dialogueCount: number;
}

export interface LessonExercise {
  dialogueId: string;
  order: number;
  startMs: number;
  endMs: number;
  speaker: string | null;
  hint: string | null;
  answerPattern?: { length: number; firstLetter: string }[];
  translations: { languageCode: string; text: string }[];
}

export interface Lesson {
  scene: CatalogScene & {
    description: string | null;
    sourceAttribution: string | null;
    video: {
      provider: "YOUTUBE";
      videoId: string;
      startMs: number;
      endMs: number;
    };
  };
  lessonVersion: string;
  exercises: LessonExercise[];
}

export interface AnswerSubmission {
  dialogueId: string;
  lessonVersion: string;
  answer: string;
  characterFeedback?: boolean;
}

export interface CharacterFeedback {
  checkedAnswer: string;
  matchedPrefix: number;
}

export interface AnswerResult {
  dialogueId: string;
  correct: boolean;
  characterFeedback?: CharacterFeedback;
}

export interface SceneProgress {
  scene: CatalogScene;
  correctDialogueIds?: string[];
  totalExercises: number;
  attemptedExercises: number;
  correctExercises: number;
  attemptCount: number;
  completed: boolean;
  lastAttemptAt: string | null;
}

export interface Learner {
  id: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN";
}

interface Credentials {
  email: string;
  password: string;
}

type AuthResponse = { user: Learner; accessToken: string };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class LingoraApi {
  readonly admin = new AdminApi((path, init) => this.authorized(path, init));

  private accessToken: string | null = null;
  private ownerId: string | null = null;
  private sessionGeneration = 0;
  private refreshing: Promise<string> | null = null;
  private readonly base: string;

  constructor(
    baseUrl: string,
    private readonly onExpired: () => void = () => undefined,
    private readonly transport: typeof fetch = (...args) =>
      globalThis.fetch(...args),
  ) {
    this.base = baseUrl.replace(/\/+$/, "");
  }

  async restoreSession(): Promise<Learner | null> {
    try {
      const generation = this.sessionGeneration;
      await this.refresh();
      const learner = await this.authorized<Learner>("/users/me");
      if (this.sessionGeneration !== generation) return null;
      this.ownerId = learner.id;
      return learner;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  }

  async signIn(credentials: Credentials): Promise<Learner> {
    const { accessToken, user } = await this.auth<AuthResponse>(
      "/auth/login",
      credentials,
    );
    this.acceptSession(accessToken, user);
    return user;
  }

  async register(
    credentials: Credentials & { name: string },
  ): Promise<Learner> {
    const { accessToken, user } = await this.auth<AuthResponse>(
      "/auth/register",
      credentials,
    );
    this.acceptSession(accessToken, user);
    return user;
  }

  async signOut(): Promise<void> {
    await this.authorized<void>("/auth/logout", this.authRequest());
    this.clearSession();
  }

  listScenes(
    page: number,
    search: string,
    signal?: AbortSignal,
    filters: CatalogFilters = {},
  ): Promise<Page<CatalogScene>> {
    const query = new URLSearchParams({ page: String(page), limit: String(filters.limit ?? 12) });
    if (filters.language) query.set("language", filters.language);
    if (filters.category) query.set("category", filters.category);
    if (filters.level) query.set("level", filters.level);
    if (filters.sort) query.set("sort", filters.sort);
    if (filters.exclude?.length) query.set("exclude", filters.exclude.join(","));
    if (search.trim()) query.set("search", search.trim());
    return this.request(`/scenes?${query}`, { signal });
  }

  listFavorites(
    page: number,
    limit: number,
    signal?: AbortSignal,
    sceneIds: string[] = [],
  ): Promise<Page<CatalogScene>> {
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (sceneIds.length) query.set("sceneIds", sceneIds.join(","));
    return this.authorized(`/users/me/favorites?${query}`, { signal });
  }

  setFavorite(sceneId: string, saved: boolean): Promise<void> {
    return this.authorized(`/users/me/favorites/${encodeURIComponent(sceneId)}`, {
      method: saved ? "PUT" : "DELETE",
    });
  }

  getCatalogLanguages(signal?: AbortSignal): Promise<CatalogLanguage[]> {
    return this.request("/languages", { signal });
  }

  getCatalogCategories(signal?: AbortSignal): Promise<CatalogCategory[]> {
    return this.request("/categories", { signal });
  }

  getLesson(slug: string, signal?: AbortSignal): Promise<Lesson> {
    return this.authorized(`/scenes/${encodeURIComponent(slug)}/lesson`, {
      signal,
    });
  }

  previewAnswer(
    slug: string,
    input: Omit<AnswerSubmission, "characterFeedback">,
    signal: AbortSignal,
  ): Promise<CharacterFeedback> {
    return this.authorized(
      `/scenes/${encodeURIComponent(slug)}/lesson/answers/preview`,
      { method: "POST", body: JSON.stringify(input), signal },
    );
  }

  submitAnswer(slug: string, input: AnswerSubmission): Promise<AnswerResult> {
    return this.authorized(
      `/scenes/${encodeURIComponent(slug)}/lesson/answers`,
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
  }

  listProgress(
    page: number,
    limit: number,
    signal?: AbortSignal,
    status: ProgressStatus = "all",
    sceneIds: string[] = [],
  ): Promise<Page<SceneProgress>> {
    const query = new URLSearchParams({
      page: String(page),
      limit: String(limit),
    });
    if (status !== "all") query.set("status", status);
    if (sceneIds.length) query.set("sceneIds", sceneIds.join(","));
    return this.authorized(`/users/me/progress?${query}`, { signal });
  }

  getSceneProgress(slug: string, signal?: AbortSignal): Promise<SceneProgress> {
    return this.authorized(`/users/me/progress/${encodeURIComponent(slug)}`, {
      signal,
    });
  }

  private async authorized<T>(
    path: string,
    init: RequestInit = {},
  ): Promise<T> {
    const send = (token: string) => {
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${token}`);
      return this.request<T>(path, { ...init, headers });
    };
    const token = this.accessToken;
    const generation = this.sessionGeneration;
    if (!token) throw new ApiError(401, "Sign in to continue.");
    try {
      return await send(token);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
    }

    // A 401 comes from the auth guard before the operation runs.
    // Never replay a write after a failed connection or a server error.
    init.signal?.throwIfAborted();
    if (this.sessionGeneration !== generation)
      throw new ApiError(401, "Your session changed.");
    const renewed =
      this.accessToken === token ? await this.refresh() : this.accessToken;
    if (!renewed || this.sessionGeneration !== generation)
      throw new ApiError(401, "Sign in to continue.");
    init.signal?.throwIfAborted();
    try {
      return await send(renewed);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 401 &&
        this.accessToken === renewed
      ) {
        this.expire();
      }
      throw error;
    }
  }

  private refresh(): Promise<string> {
    if (this.refreshing) return this.refreshing;
    const generation = this.sessionGeneration;
    const ownerId = this.ownerId;
    const renew = async () => {
      const { accessToken } = await this.auth<{ accessToken: string }>(
        "/auth/refresh",
      );
      if (ownerId) {
        const learner = await this.request<Learner>("/users/me", {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (learner.id !== ownerId)
          throw new ApiError(401, "Your session changed. Sign in again.");
      }
      return accessToken;
    };
    // Coordinate refresh-cookie rotation across tabs where Web Locks are available.
    const locks = globalThis.navigator?.locks;
    const operation = locks
      ? locks.request(`lingora-refresh:${this.base}`, renew)
      : renew();
    this.refreshing = operation
      .then((accessToken) => {
        if (this.sessionGeneration !== generation)
          throw new ApiError(401, "Your session changed.");
        this.accessToken = accessToken;
        return accessToken;
      })
      .catch((error: unknown) => {
        if (
          error instanceof ApiError &&
          error.status === 401 &&
          this.sessionGeneration === generation
        )
          this.expire();
        throw error;
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  private acceptSession(accessToken: string, learner: Learner): void {
    this.sessionGeneration += 1;
    this.accessToken = accessToken;
    this.ownerId = learner.id;
  }

  private clearSession(): void {
    this.sessionGeneration += 1;
    this.accessToken = null;
    this.ownerId = null;
  }

  private expire(): void {
    this.clearSession();
    this.onExpired();
  }

  private auth<T>(path: string, body?: object): Promise<T> {
    return this.request<T>(path, this.authRequest(body));
  }

  private authRequest(body?: object): RequestInit {
    return {
      credentials: "include",
      method: "POST",
      headers: { "X-Lingora-CSRF": "1" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    };
  }

  private async request<T>(path: string, init: RequestInit): Promise<T> {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    const response = await this.transport(`${this.base}${path}`, {
      credentials: "omit",
      ...init,
      headers,
    });
    if (!response.ok) {
      const data: unknown = await response.json().catch(() => null);
      const message =
        data && typeof data === "object" && "message" in data
          ? data.message
          : undefined;
      const safeMessage =
        response.status >= 500
          ? "Lingora could not complete this request. Try again in a moment."
          : typeof message === "string"
            ? message
            : Array.isArray(message)
              ? message
                  .filter((item): item is string => typeof item === "string")
                  .join(" ")
              : "The request could not be completed.";
      throw new ApiError(
        response.status,
        safeMessage || "The request could not be completed.",
      );
    }
    return (response.status === 204 ? undefined : await response.json()) as T;
  }
}
