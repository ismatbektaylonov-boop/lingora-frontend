import { describe, expect, it, vi } from "vitest";
import { LingoraApi } from "./client";

const root = "http://localhost:4000/api/v1";
const user = { id: "learner", name: "Learner", email: "learner@example.test", role: "USER" };
const input = {
  dialogueId: "slide",
  lessonVersion: "edition",
  answer: "A response",
};
const json = (body: unknown, status = 200) => Response.json(body, { status });

describe("Lingora API", () => {
  it("uses the same paths, encoded slugs, pagination and answer payload as the backend", async () => {
    const requests = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ user, accessToken: "token" }))
      .mockResolvedValueOnce(json({ exercises: [] }))
      .mockResolvedValueOnce(json({ correct: true }))
      .mockResolvedValueOnce(json({ items: [] }));
    const api = new LingoraApi(root, undefined, requests);
    await api.signIn({ email: user.email, password: "practice phrase" });
    await api.getLesson("café");
    await api.submitAnswer("café", input);
    await api.listProgress(2, 12);
    expect(requests.mock.calls.map(([url]) => url)).toEqual([
      root + "/auth/login",
      root + "/scenes/caf%C3%A9/lesson",
      root + "/scenes/caf%C3%A9/lesson/answers",
      root + "/users/me/progress?page=2&limit=12",
    ]);
    expect(requests.mock.calls[0][1]?.credentials).toBe("include");
    expect(
      new Headers(requests.mock.calls[0][1]?.headers).get("X-Lingora-CSRF"),
    ).toBe("1");
    expect(requests.mock.calls[2][1]?.body).toBe(JSON.stringify(input));
    expect(
      new Headers(requests.mock.calls[2][1]?.headers).get("Authorization"),
    ).toBe("Bearer token");
  });

  it("shares one refresh between concurrent 401 responses and retries with the new token", async () => {
    const transport = vi.fn<typeof fetch>(async (url, init) => {
      if (url === root + "/auth/login")
        return json({ user, accessToken: "old" });
      if (url === root + "/auth/refresh") return json({ accessToken: "new" });
      if (url === root + "/users/me") return json(user);
      return new Headers(init?.headers).get("Authorization") === "Bearer new"
        ? json({ ok: true })
        : json({}, 401);
    });
    const api = new LingoraApi(root, undefined, transport);
    await api.signIn({ email: user.email, password: "practice phrase" });
    await Promise.all([api.getLesson("scene"), api.getSceneProgress("scene")]);
    expect(
      transport.mock.calls.filter(([url]) => url === root + "/auth/refresh"),
    ).toHaveLength(1);
  });

  it("never replays an answer if session renewal returns another learner", async () => {
    const expired = vi.fn();
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ user, accessToken: "old" }))
      .mockResolvedValueOnce(json({}, 401))
      .mockResolvedValueOnce(json({ accessToken: "another-session" }))
      .mockResolvedValueOnce(json({ ...user, id: "someone-else" }));
    const api = new LingoraApi(root, expired, transport);
    await api.signIn({ email: user.email, password: "practice phrase" });
    await expect(api.submitAnswer("scene", input)).rejects.toMatchObject({
      status: 401,
    });
    expect(
      transport.mock.calls.filter(([url]) => String(url).endsWith("/answers")),
    ).toHaveLength(1);
    expect(expired).toHaveBeenCalledOnce();
  });

  it.each([503, 409, "offline"] as const)(
    "does not retry a submission on %s",
    async (failure) => {
      const transport = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(json({ user, accessToken: "token" }));
      if (failure === "offline")
        transport.mockRejectedValueOnce(new TypeError("Network error"));
      else transport.mockResolvedValueOnce(json({}, failure));
      const api = new LingoraApi(root, undefined, transport);
      await api.signIn({ email: user.email, password: "practice phrase" });
      await expect(api.submitAnswer("scene", input)).rejects.toBeInstanceOf(
        Error,
      );
      expect(transport).toHaveBeenCalledTimes(2);
    },
  );
});

describe("admin API", () => {
  it("loads every dialogue page and sends the full order with the current bearer token", async () => {
    const admin = { ...user, role: "ADMIN" };
    const transport = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ user: admin, accessToken: "admin-token" }))
      .mockResolvedValueOnce(json({ items: [{ id: "later" }], pagination: { totalPages: 2 } }))
      .mockResolvedValueOnce(json({ items: [{ id: "earlier" }], pagination: { totalPages: 2 } }))
      .mockResolvedValueOnce(json([]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const api = new LingoraApi(root, undefined, transport);
    await api.signIn({ email: admin.email, password: "practice phrase" });

    const dialogues = await api.admin.loadSceneDialogues("scene");
    await api.admin.reorderDialogues("scene", dialogues.map(({ id }) => id).reverse());
    await expect(api.admin.deleteDialogue("earlier")).resolves.toBeUndefined();

    expect(transport.mock.calls.slice(1).map(([url, init]) => [url, init?.method])).toEqual([
      [root + "/admin/scenes/scene/dialogues?page=1&limit=100", undefined],
      [root + "/admin/scenes/scene/dialogues?page=2&limit=100", undefined],
      [root + "/admin/scenes/scene/dialogues/order", "PUT"],
      [root + "/admin/dialogues/earlier", "DELETE"],
    ]);
    const [, reorder] = transport.mock.calls[3];
    expect(new Headers(reorder?.headers).get("Authorization")).toBe("Bearer admin-token");
    expect(JSON.parse(String(reorder?.body))).toEqual({ dialogueIds: ["earlier", "later"] });
  });
});
