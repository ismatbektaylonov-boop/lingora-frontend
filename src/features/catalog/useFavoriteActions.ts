import { useRef, useState } from "react";
import type { CatalogScene, LingoraApi } from "@/api/client";

export function useFavoriteActions(api: LingoraApi) {
  const lock = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();

  async function change(scene: CatalogScene, saved: boolean) {
    if (lock.current.has(scene.id)) return false;
    lock.current.add(scene.id);
    setPending(new Set(lock.current));
    setNotice(undefined);
    try {
      await api.setFavorite(scene.id, saved);
      setNotice({ text: saved ? "Scene saved to favorites." : "Scene removed from favorites." });
      return true;
    } catch {
      setNotice({ text: "Couldn’t update favorites. Try again.", error: true });
      return false;
    } finally {
      lock.current.delete(scene.id);
      setPending(new Set(lock.current));
    }
  }

  return { change, notice, pending };
}
