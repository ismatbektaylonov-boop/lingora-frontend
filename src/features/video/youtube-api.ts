export type VideoCue = { videoId: string; startSeconds?: number; endSeconds?: number };

export interface IFramePlayer {
  cueVideoById(cue: VideoCue): void;
  loadVideoById(cue: VideoCue): void;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setPlaybackRate(rate: number): void;
  getPlaybackRate(): number;
  getAvailablePlaybackRates(): number[];
  getCurrentTime(): number;
  getDuration(): number;
  getPlayerState(): number;
  destroy(): void;
}

type PlayerEvent = { target: IFramePlayer };
type YouTubeApi = {
  Player: new (iframe: HTMLIFrameElement, options: {
    events: {
      onReady: (event: PlayerEvent) => void;
      onError: (event: PlayerEvent & { data: number }) => void;
    };
  }) => IFramePlayer;
};

type YouTubeWindow = Window & {
  YT?: YouTubeApi;
  onYouTubeIframeAPIReady?: () => void;
};

let loading: Promise<YouTubeApi> | undefined;

export function loadYouTubeApi(): Promise<YouTubeApi> {
  const browser = window as YouTubeWindow;
  if (browser.YT?.Player) return Promise.resolve(browser.YT);
  if (loading) return loading;

  const request = new Promise<YouTubeApi>((resolve, reject) => {
    const script = document.createElement("script");
    const previousCallback = browser.onYouTubeIframeAPIReady;
    const ready = () => {
      if (!browser.YT?.Player) return;
      finish();
      resolve(browser.YT);
      previousCallback?.();
    };
    const timer = window.setTimeout(fail, 12000);

    function finish() {
      window.clearTimeout(timer);
      script.onerror = null;
      if (browser.onYouTubeIframeAPIReady === ready) {
        browser.onYouTubeIframeAPIReady = previousCallback;
      }
    }

    function fail() {
      finish();
      script.remove();
      reject(new Error("YouTube API unavailable"));
    }

    browser.onYouTubeIframeAPIReady = ready;
    script.async = true;
    script.src = "https://www.youtube.com/iframe_api";
    script.onerror = fail;
    document.head.appendChild(script);
  });
  loading = request.catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}
