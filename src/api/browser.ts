import { LingoraApi } from "@/api/client";

export function createLingoraApi(onExpired?: () => void): LingoraApi {
  const base =
    process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:4000/api/v1";
  return new LingoraApi(base, onExpired);
}
