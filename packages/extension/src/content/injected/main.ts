import {
  looksLikePotentialPrivacyCall,
  matchHttpPrivacyBlock,
  matchWsPrivacyBlock,
  type MainWorldConfig,
  type PrivacyBlockKind,
} from './matcher.js';

const FLAG = '__shieldvn_main_installed__';
if (!(window as unknown as Record<string, unknown>)[FLAG]) {
  (window as unknown as Record<string, unknown>)[FLAG] = true;

  let cfg: MainWorldConfig | null = null;
  const configWaiters: Array<() => void> = [];

  const setCfg = (next: MainWorldConfig | null) => {
    if (!next) return;
    cfg = next;
    while (configWaiters.length > 0) configWaiters.shift()?.();
  };

  const readCfg = () => {
    try {
      const raw = document.documentElement?.dataset.shieldvnConfig;
      if (raw) setCfg(JSON.parse(raw) as MainWorldConfig);
    } catch {
      // ignore malformed JSON
    }
  };
  readCfg();
  window.addEventListener('shieldvn:config', (e) => {
    const detail = (e as CustomEvent<MainWorldConfig>).detail;
    if (detail) setCfg(detail);
  });

  const waitForConfig = (timeoutMs = 250): Promise<void> => {
    if (cfg) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = window.setTimeout(resolve, timeoutMs);
      configWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  };

  const reportBlocked = (channel: string, kind: PrivacyBlockKind, detail: string) => {
    window.dispatchEvent(new CustomEvent('shieldvn:privacy-blocked', { detail: { kind } }));
    if (cfg?.debugInspector) {
      window.dispatchEvent(
        new CustomEvent('shieldvn:debug', {
          detail: { platform: cfg.platform, event: `blocked_${channel}:${kind}`, detail: detail.slice(0, 180) },
        }),
      );
    }
  };

  const decodeBytes = (bytes: ArrayBufferLike, byteOffset = 0, byteLength?: number): string => {
    try {
      const len = byteLength !== undefined ? Math.min(byteLength, 4096) : Math.min(bytes.byteLength, 4096);
      return new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(byteOffset, byteOffset + len));
    } catch {
      return '';
    }
  };

  const bodyToStringSync = (body: unknown): string => {
    if (!body) return '';
    if (typeof body === 'string') return body;
    if (body instanceof URLSearchParams) return body.toString();
    if (body instanceof FormData) {
      const parts: string[] = [];
      body.forEach((v, k) => {
        if (typeof v === 'string') parts.push(`${k}=${v.slice(0, 400)}`);
      });
      return parts.join('&');
    }
    if (body instanceof ArrayBuffer) return decodeBytes(body);
    if (ArrayBuffer.isView(body)) return decodeBytes(body.buffer, body.byteOffset, body.byteLength);
    return '';
  };

  const readFetchBody = async (input: RequestInfo | URL, init?: RequestInit): Promise<string> => {
    if (init?.body !== undefined && init?.body !== null) {
      if (init.body instanceof Blob) {
        try {
          return (await init.body.slice(0, 8192).text()) || '';
        } catch {
          return '';
        }
      }
      return bodyToStringSync(init.body);
    }
    if (input instanceof Request && input.method !== 'GET' && input.method !== 'HEAD') {
      try {
        return (await input.clone().text()).slice(0, 8192);
      } catch {
        return '';
      }
    }
    return '';
  };

  const FAKE_GQL_JSON = '{"data":{}}';

  const LEARN_DOC_RE = /Friend|Unfriend|Page.*Like|Page.*Unlike|PagesComet|Group|Block|Unblock|Save|Unsave|Post.*Delete|Post.*Privacy|Timeline|Comment|CollectionList|Stories|Video|Reel|Polaris|xdt_shortcode/i;
  const CAPTURE_GQL_RE = /AllFriends|FriendsList|FriendRequest|OutgoingRequest|AppCollection|LikedPages|PagesComet|GroupsComet|SaveDashboard|BlockedUser|Blocking|Timeline|Comment|Video|Reel|Polaris|xdt_shortcode/i;
  const isFbHost = /(^|\.)facebook\.com$/.test(location.hostname);
  const isIgHost = /(^|\.)instagram\.com$/.test(location.hostname);

  let gqlPath = location.pathname;
  const gqlBuffer: Array<{ platform: string; name: string; docId: string; text: string }> = [];

  const pushGqlCapture = (name: string, docId: string, text: string) => {
    if (!text) return;
    if (location.pathname !== gqlPath) {
      gqlPath = location.pathname;
      gqlBuffer.length = 0;
    }
    const entry = { platform: isFbHost ? 'facebook' : isIgHost ? 'instagram' : 'web', name, docId, text: text.slice(0, 400_000) };
    gqlBuffer.push(entry);
    if (gqlBuffer.length > 25) gqlBuffer.shift();
    window.dispatchEvent(new CustomEvent('shieldvn:gql-response', { detail: entry }));
  };

  window.addEventListener('shieldvn:flush-gql-buffer', () => {
    for (const entry of gqlBuffer) {
      window.dispatchEvent(new CustomEvent('shieldvn:gql-response', { detail: entry }));
    }
  });

  const maybeLearnDocId = (url: string, bodyText: string): { name: string; docId: string } | null => {
    if (!url.includes('/api/graphql') || !bodyText) return null;
    if (!isFbHost && cfg?.platform !== 'facebook') return null;
    const nameMatch = bodyText.match(/(?:^|&)fb_api_req_friendly_name=([^&]+)/);
    const idMatch = bodyText.match(/(?:^|&)doc_id=(\d{10,})/);
    if (!nameMatch?.[1]) return null;
    const name = decodeURIComponent(nameMatch[1]);
    const docId = idMatch?.[1] ?? '';
    if (docId && LEARN_DOC_RE.test(name)) {
      let variables: Record<string, unknown> | undefined;
      const varMatch = bodyText.match(/(?:^|&)variables=([^&]+)/);
      if (varMatch?.[1] && varMatch[1].length < 4096) {
        try {
          const parsed = JSON.parse(decodeURIComponent(varMatch[1].replace(/\+/g, ' '))) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            variables = parsed as Record<string, unknown>;
          }
        } catch {
          // ignore malformed variables
        }
      }
      window.dispatchEvent(new CustomEvent('shieldvn:learned-docid', { detail: { name, docId, variables } }));
    }
    return { name, docId };
  };

  const shouldCaptureResponse = (url: string, meta: { name: string; docId: string } | null): boolean => {
    if (isIgHost && url.includes('/api/v1/media/')) return true;
    if (url.includes('/api/graphql') && meta && CAPTURE_GQL_RE.test(meta.name)) return true;
    if (isIgHost && url.includes('/api/graphql') && /media|reel|shortcode|video/i.test(meta?.name ?? url)) return true;
    return false;
  };

  // 1. Intercept fetch (handles string, URL, Request clones, Blob, FormData, URLSearchParams, cold-start wait)
  const origFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const bodyText = await readFetchBody(input, init);
    const meta = maybeLearnDocId(url, bodyText);
    if (!cfg && looksLikePotentialPrivacyCall(url, bodyText)) {
      await waitForConfig(250);
    }
    const blocked = matchHttpPrivacyBlock(cfg, url, bodyText);
    if (blocked) {
      reportBlocked('fetch', blocked, url);
      return new Response(FAKE_GQL_JSON, {
        status: 200,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }
    const res = await origFetch(input, init);
    if (shouldCaptureResponse(url, meta)) {
      // Non-blocking clone so page latency is unaffected
      res.clone().text().then((txt) => pushGqlCapture(meta?.name || url, meta?.docId || '', txt)).catch(() => {});
    }
    return res;
  };

  // 2. Intercept XMLHttpRequest with realistic synthetic 200 response so story players never hang/retry
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (
    this: XMLHttpRequest & { __svnUrl?: string },
    method: string,
    url: string | URL,
    async?: boolean,
    username?: string | null,
    password?: string | null,
  ) {
    this.__svnUrl = typeof url === 'string' ? url : url.toString();
    return origOpen.call(this, method, url, async ?? true, username ?? null, password ?? null);
  };
  XMLHttpRequest.prototype.send = function (
    this: XMLHttpRequest & { __svnUrl?: string },
    body?: Document | XMLHttpRequestBodyInit | null,
  ) {
    const url = this.__svnUrl ?? '';
    const bodyText = bodyToStringSync(body);
    const meta = maybeLearnDocId(url, bodyText);
    const blocked = matchHttpPrivacyBlock(cfg, url, bodyText);
    if (blocked) {
      reportBlocked('xhr', blocked, url);
      const xhr = this;
      const responsePayload = xhr.responseType === 'json' ? { data: {} } : FAKE_GQL_JSON;
      queueMicrotask(() => {
        try {
          Object.defineProperty(xhr, 'readyState', { value: 4, configurable: true });
          Object.defineProperty(xhr, 'status', { value: 200, configurable: true });
          Object.defineProperty(xhr, 'statusText', { value: 'OK', configurable: true });
          Object.defineProperty(xhr, 'responseText', { value: FAKE_GQL_JSON, configurable: true });
          Object.defineProperty(xhr, 'response', { value: responsePayload, configurable: true });
        } catch {
          // ignore non-configurable runtime properties
        }
        xhr.dispatchEvent(new Event('readystatechange'));
        xhr.dispatchEvent(new ProgressEvent('load'));
        xhr.dispatchEvent(new ProgressEvent('loadend'));
      });
      return;
    }
    if (shouldCaptureResponse(url, meta)) {
      this.addEventListener('load', () => {
        try {
          if (!this.responseType || this.responseType === 'text') {
            pushGqlCapture(meta?.name || url, meta?.docId || '', this.responseText || '');
          }
        } catch {
          // ignore unreadable XHR response
        }
      }, { once: true });
    }
    return origSend.call(this, body ?? null);
  };

  // 3. Intercept navigator.sendBeacon (used when advancing slides or closing story tab)
  if (typeof navigator.sendBeacon === 'function') {
    const origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url: string | URL, data?: BodyInit | null): boolean => {
      const urlStr = typeof url === 'string' ? url : url.toString();
      const bodyText = data instanceof Blob ? '' : bodyToStringSync(data);
      const blocked = matchHttpPrivacyBlock(cfg, urlStr, bodyText);
      if (blocked) {
        reportBlocked('beacon', blocked, urlStr);
        return true;
      }
      return origBeacon(url, data);
    };
  }

  // 4. Intercept WebSocket send for FB MQTT, Zalo WS, and Instagram MQTT gateways
  const origWsSend = WebSocket.prototype.send;
  WebSocket.prototype.send = function (this: WebSocket, data: string | ArrayBufferLike | Blob | ArrayBufferView) {
    if (cfg?.enabled) {
      let text = '';
      if (typeof data === 'string') text = data;
      else if (data instanceof ArrayBuffer) text = decodeBytes(data);
      else if (ArrayBuffer.isView(data)) text = decodeBytes(data.buffer, data.byteOffset, data.byteLength);
      const blocked = matchWsPrivacyBlock(cfg, this.url || '', text);
      if (blocked) {
        reportBlocked('ws', blocked, this.url || text);
        return;
      }
    }
    return origWsSend.call(this, data);
  };

  // 5. Prevent Facebook News Feed auto-reload on tab switch
  const origAddListener = document.addEventListener.bind(document);
  document.addEventListener = function (type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) {
    if (type === 'visibilitychange' && cfg?.enabled && cfg.platform === 'facebook' && cfg.facebook.preventAutoReload) {
      return;
    }
    return origAddListener(type, listener, options);
  };
}
