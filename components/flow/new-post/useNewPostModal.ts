
import { useState, useRef, useEffect, useCallback } from "react";
import { telegramAuthHeaders } from "@/lib/telegram/clientAuth";
import type {
  FlowImageAttachment,
  FlowLinkAttachment,
  YouTubeMetadata,
} from "./types";
import {
  completeUrlEndingBefore,
  extractStandaloneUrlsFromText,
  extractUrlsFromText,
  isBareLinkPreview,
  isYouTubeVideo,
  isProbablyImageUrl,
  normalizeExtractedUrl,
  normalizePastedUrl,
  urlDedupeKey,
} from "./utils";
import { resolveFlowComposerLanguage } from "@/lib/flow/language";
import {
  applyFlowClassification,
  type FlowClassification,
} from "@/lib/flow/classification";

interface UseNewPostModalParams {
  open: boolean;
  onClose: () => void;
  onCreated?: (item?: any, crosspost?: unknown) => void;
  itemId?: string | null;
  lang?: string | null;
}

/**
 * Preview requests are debounced per destination: the attachment and its
 * skeleton appear synchronously, but the network call waits this long so a
 * paste followed by typing the same URL (or a double trigger) collapses
 * into one request. Retries skip the wait.
 */
export const LINK_PREVIEW_DEBOUNCE_MS = 300;

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

async function readResponse(res: Response): Promise<any> {
  return res.json().catch(() => ({}));
}

function readStoredLanguageChoice(): string | null {
  if (typeof window === "undefined") return null;

  try {
    return window.localStorage.getItem("merkurov.language-choice");
  } catch {
    return null;
  }
}

export function useNewPostModal({
  open,
  onClose,
  onCreated,
  itemId,
  lang,
}: UseNewPostModalParams) {
  const [item, setItem] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [bodyMd, setBodyMd] = useState("");

  const [links, setLinks] = useState<FlowLinkAttachment[]>([]);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [youtubeMetadata, setYoutubeMetadata] =
    useState<YouTubeMetadata | null>(null);
  const [images, setImages] = useState<FlowImageAttachment[]>([]);

  const [showLinkInput, setShowLinkInput] = useState(false);
  const [showYouTubeInput, setShowYouTubeInput] = useState(false);

  const [saveState, setSaveState] = useState<any>("idle");
  const [error, setError] = useState<string | null>(null);

  const [isInitializing, setIsInitializing] = useState(false);
  const [isParsingLink, setIsParsingLink] = useState(false);
  const [isParsingYouTube, setIsParsingYouTube] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Async results must never be written back after the composer was closed,
  // cleared or the attachment they belong to was removed. The counters also
  // keep the existing loading states truthful when requests overlap.
  const linkEpochRef = useRef(0);
  const linkRequestSeqRef = useRef(0);
  const linkRequestsRef = useRef<Map<string, number>>(new Map());
  const suppressedLinkKeysRef = useRef<Set<string>>(new Set());
  const pendingLinkParsesRef = useRef<Set<number>>(new Set());
  const linkDebounceRef = useRef<
    Map<string, { timer: ReturnType<typeof setTimeout>; resolve: () => void }>
  >(new Map());
  const youtubeRequestSeqRef = useRef(0);
  const pendingYouTubeParsesRef = useRef<Set<number>>(new Set());
  const uploadEpochRef = useRef(0);
  const uploadSeqRef = useRef(0);
  const pendingUploadsRef = useRef<Set<number>>(new Set());

  const isEditing = Boolean(itemId);

  const canClear = Boolean(
    title.trim() ||
      bodyMd.trim() ||
      links.length > 0 ||
      youtubeUrl ||
      youtubeMetadata ||
      images.length > 0,
  );

  const canPost = Boolean(
    bodyMd.trim() ||
      links.length > 0 ||
      youtubeUrl ||
      youtubeMetadata ||
      images.length > 0,
  );

  const busy =
    isInitializing ||
    isParsingLink ||
    isParsingYouTube ||
    isUploadingImage ||
    isPublishing ||
    isClearing;

  // Preview parsing is deliberately *not* a publishing prerequisite. A link
  // already exists as an attachment with its original URL while metadata is
  // being enriched, so the author can publish immediately.
  const canSubmit =
    canPost &&
    !isInitializing &&
    !isPublishing &&
    !isUploadingImage &&
    !isClearing;

  // Wake a debounced parse early; its epoch/suppression guards decide
  // whether it may still fetch or must quietly give up.
  const cancelLinkDebounce = useCallback((key?: string) => {
    const entries = key
      ? [[key, linkDebounceRef.current.get(key)] as const]
      : Array.from(linkDebounceRef.current.entries());

    for (const [entryKey, pending] of entries) {
      if (!pending) continue;

      clearTimeout(pending.timer);
      linkDebounceRef.current.delete(entryKey);
      pending.resolve();
    }
  }, []);

  // Reset the composer when it closes.
  useEffect(() => {
    if (!open) {
      // Invalidate every request that may still be running so its result
      // cannot repopulate the next composer session.
      linkEpochRef.current += 1;
      youtubeRequestSeqRef.current += 1;
      uploadEpochRef.current += 1;
      cancelLinkDebounce();
      linkRequestsRef.current.clear();
      suppressedLinkKeysRef.current.clear();
      pendingLinkParsesRef.current.clear();
      pendingYouTubeParsesRef.current.clear();
      pendingUploadsRef.current.clear();

      setItem(null);
      setTitle("");
      setBodyMd("");
      setLinks([]);
      setYoutubeUrl("");
      setYoutubeMetadata(null);
      setImages([]);
      setShowLinkInput(false);
      setShowYouTubeInput(false);
      setError(null);
      setSaveState("idle");
      setIsInitializing(false);
      setIsParsingLink(false);
      setIsParsingYouTube(false);
      setIsUploadingImage(false);
      setIsPublishing(false);
      setIsClearing(false);
      return;
    }

    if (!itemId) {
      setItem({ id: "new" });
      return;
    }

    let cancelled = false;

    async function loadItem() {
      setIsInitializing(true);
      setError(null);

      try {
        const res = await fetch(
          `/api/flow/items/${encodeURIComponent(itemId!)}`,
          { cache: "no-store", ...(Object.keys(telegramAuthHeaders()).length
            ? { headers: telegramAuthHeaders() }
            : {}) },
        );

        const data = await readResponse(res);

        if (!res.ok) {
          throw new Error(data.error || "Failed to load item.");
        }

        const found = data.item;

        if (!found || cancelled) return;

        setItem(found);
        setTitle(found.title || "");
        setBodyMd(found.body_md || "");

        const meta =
          found.metadata && typeof found.metadata === "object"
            ? found.metadata
            : {};

        const youtube = meta.youtube as
          | YouTubeMetadata
          | undefined;

        if (youtube) {
          setYoutubeMetadata(youtube);

          if (youtube.video_id) {
            setYoutubeUrl(
              `https://www.youtube.com/watch?v=${youtube.video_id}`,
            );
          }
        } else if (
          found.source_url &&
          isYouTubeVideo(found.source_url)
        ) {
          setYoutubeUrl(found.source_url);
        } else {
          setYoutubeUrl("");
          setYoutubeMetadata(null);
        }

        // Restore current and legacy link records. `metadata.links` is still
        // produced by older Flow versions and must survive an edit instead of
        // being dropped when the composer writes its complete metadata object.
        const restoredLinks: FlowLinkAttachment[] = [];
        const restoredLinkKeys = new Set<string>();
        const rawLinks = Array.isArray(meta.link_previews)
          ? meta.link_previews
          : Array.isArray(meta.linkPreviews)
            ? meta.linkPreviews
            : meta.link_preview
              ? [meta.link_preview]
              : meta.linkPreview
                ? [meta.linkPreview]
                : [];
        const legacyLinks = Array.isArray(meta.links) ? meta.links : [];

        const addRestoredLink = (raw: unknown) => {
          let preview: Record<string, any> = {};
          let urlInput = "";

          if (typeof raw === "string") {
            urlInput = raw;
          } else if (raw && typeof raw === "object") {
            preview = raw as Record<string, any>;
            urlInput =
              typeof preview.url === "string" ? preview.url : "";
          }

          const url = normalizeExtractedUrl(urlInput);

          if (!url) return;

          const key = urlDedupeKey(url);

          if (restoredLinkKeys.has(key)) return;

          restoredLinkKeys.add(key);

          const restoredPreview = {
            ...preview,
            url,
            title:
              typeof preview.title === "string" && preview.title.trim()
                ? preview.title
                : url,
          };

          restoredLinks.push({
            id: makeId("link"),
            url,
            preview: restoredPreview,
            // A stored bare record is shown as such, with a chance to
            // re-parse it, instead of masquerading as a full preview.
            status: isBareLinkPreview(restoredPreview, url)
              ? "partial"
              : "ready",
          });
        };

        for (const raw of rawLinks) addRestoredLink(raw);
        for (const raw of legacyLinks) addRestoredLink(raw);

        if (
          found.source_url &&
          !isYouTubeVideo(found.source_url)
        ) {
          const sourceUrl = normalizeExtractedUrl(found.source_url);

          if (
            sourceUrl &&
            !restoredLinkKeys.has(urlDedupeKey(sourceUrl))
          ) {
            restoredLinks.push({
              id: makeId("link"),
              url: sourceUrl,
              preview: {
                url: sourceUrl,
                title: sourceUrl,
              },
              status: "partial",
            });
          }
        }

        setLinks(restoredLinks);

        // Support both the current array format and legacy image fields.
        const rawImages = Array.isArray(meta.images)
          ? meta.images
          : [
              meta.public_url,
              meta.image,
              meta.image_url,
              meta.og_image,
            ].filter(Boolean);

        const restoredImages: FlowImageAttachment[] = [];

        for (const raw of rawImages) {
          let url = "";
          let name = "";

          if (typeof raw === "string") {
            url = raw.trim();
          } else if (raw && typeof raw === "object") {
            const value = raw as Record<string, unknown>;

            if (typeof value.url === "string") {
              url = value.url.trim();
            }

            if (typeof value.name === "string") {
              name = value.name;
            }
          }

          if (!url) continue;

          if (
            !restoredImages.some((image) => image.url === url)
          ) {
            restoredImages.push({
              id: makeId("image"),
              url,
              name: name || `Image ${restoredImages.length + 1}`,
            });
          }
        }

        if (!cancelled) {
          setImages(restoredImages);
        }
      } catch (err) {
        if (!cancelled) {
          console.error(
            "[useNewPostModal] Failed to load item:",
            err,
          );
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load post for editing.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    }

    void loadItem();

    return () => {
      cancelled = true;
    };
  }, [open, itemId, cancelLinkDebounce]);

  const uploadImageFile = useCallback(
    async (file: File): Promise<FlowImageAttachment> => {
      const formData = new FormData();
      formData.append("image", file);

      const res = await fetch("/api/upload", {
        method: "POST",
        ...(Object.keys(telegramAuthHeaders()).length
          ? { headers: telegramAuthHeaders() }
          : {}),
        body: formData,
      });

      const data = await readResponse(res);

      if (!res.ok || !data.success || !data.file?.url) {
        throw new Error(
          data.error || `Failed to upload ${file.name}.`,
        );
      }

      return {
        id: makeId("image"),
        url: data.file.url,
        name: file.name || "Uploaded image",
        file,
      };
    },
    [],
  );

  const beginImageUpload = () => {
    const uploadId = ++uploadSeqRef.current;

    pendingUploadsRef.current.add(uploadId);
    setIsUploadingImage(true);

    return uploadId;
  };

  const endImageUpload = (uploadId: number) => {
    pendingUploadsRef.current.delete(uploadId);
    setIsUploadingImage(pendingUploadsRef.current.size > 0);
  };

  const handleImageUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const selectedFiles = Array.from(event.target.files || []);

    if (selectedFiles.length === 0) return;

    const epoch = uploadEpochRef.current;
    const uploadId = beginImageUpload();
    setError(null);

    const uploaded: FlowImageAttachment[] = [];
    const failures: string[] = [];

    try {
      // Upload sequentially to avoid overloading the upload endpoint.
      for (const file of selectedFiles) {
        try {
          const attachment = await uploadImageFile(file);
          uploaded.push(attachment);
        } catch (err) {
          failures.push(
            err instanceof Error
              ? err.message
              : `Failed to upload ${file.name}.`,
          );
        }
      }

      if (epoch !== uploadEpochRef.current) return;

      // Keep successful uploads even when another file fails.
      if (uploaded.length > 0) {
        setImages((prev) => {
          const existingUrls = new Set(
            prev.map((image) => image.url),
          );

          return [
            ...prev,
            ...uploaded.filter(
              (image) => !existingUrls.has(image.url),
            ),
          ];
        });
      }

      if (failures.length > 0) {
        setError(
          `${uploaded.length} image(s) uploaded. ${failures.join(" ")}`,
        );
      }
    } finally {
      endImageUpload(uploadId);

      if (fileRef.current) {
        fileRef.current.value = "";
      }
    }
  };

  const removeImage = (id: string) => {
    setImages((prev) => prev.filter((image) => image.id !== id));
  };

  const removeYouTube = () => {
    // A parse that is still in flight belongs to the attachment being removed.
    youtubeRequestSeqRef.current += 1;
    pendingYouTubeParsesRef.current.clear();
    setIsParsingYouTube(false);
    setYoutubeUrl("");
    setYoutubeMetadata(null);
    setShowYouTubeInput(false);
  };

  const removeLink = (id: string) => {
    const removed = links.find((link) => link.id === id);

    if (removed) {
      // Remember the destination so an older parse response cannot restore an
      // attachment the author has just deleted.
      suppressedLinkKeysRef.current.add(urlDedupeKey(removed.url));
      cancelLinkDebounce(urlDedupeKey(removed.url));
    }

    setLinks((prev) => prev.filter((link) => link.id !== id));
  };

  /** The author accepts the bare link: hide the warning, keep the URL. */
  const acceptLinkWithoutPreview = (id: string) => {
    setLinks((prev) =>
      prev.map((link) =>
        link.id === id ? { ...link, status: "fallback", error: null } : link
      )
    );
  };

  const parseLink = useCallback(async (url: string, options?: { forceLink?: boolean; immediate?: boolean }) => {
    const normalized = normalizeExtractedUrl(url) ?? normalizePastedUrl(url);

    if (!normalized) {
      setError('Please enter a valid http or https URL.');
      return;
    }

    if (isProbablyImageUrl(normalized)) {
      setImages((prev) =>
        prev.some((image) => image.url === normalized)
          ? prev
          : [
              ...prev,
              {
                id: makeId('image-url'),
                url: normalized,
                name: 'Linked image',
              },
            ]
      );
      setShowLinkInput(false);
      return;
    }

    if (!options?.forceLink && isYouTubeVideo(normalized)) {
      await parseYouTube(normalized);
      return;
    }

    const epoch = linkEpochRef.current;
    const requestKey = urlDedupeKey(normalized);
    const requestId = ++linkRequestSeqRef.current;

    // A repeated parse of the same destination supersedes the previous one,
    // while parses of different destinations may still settle independently.
    linkRequestsRef.current.set(requestKey, requestId);
    suppressedLinkKeysRef.current.delete(requestKey);

    const isCurrent = () =>
      epoch === linkEpochRef.current && linkRequestsRef.current.get(requestKey) === requestId;

    pendingLinkParsesRef.current.add(requestId);
    setIsParsingLink(true);
    setError(null);
    setShowLinkInput(false);

    // The destination becomes a first-class attachment synchronously, in
    // its loading state. A slow preview provider must never be a
    // prerequisite for publishing, and a failed request must never lose
    // the URL the author supplied.
    setLinks((prev) => {
      if (prev.some((link) => urlDedupeKey(link.url) === requestKey)) {
        return prev.map((link) =>
          urlDedupeKey(link.url) === requestKey
            ? { ...link, status: 'loading' as const, error: null }
            : link
        );
      }

      return [
        ...prev,
        {
          id: makeId('link'),
          url: normalized,
          preview: {
            url: normalized,
            title: normalized,
          },
          status: 'loading' as const,
          error: null,
        },
      ];
    });

    try {
      if (!options?.immediate) {
        // Debounce per destination: a newer parse of the same URL wakes
        // this one early, and the isCurrent guard below then retires it
        // without a request. Different destinations never block each other.
        cancelLinkDebounce(requestKey);
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => {
            linkDebounceRef.current.delete(requestKey);
            resolve();
          }, LINK_PREVIEW_DEBOUNCE_MS);

          linkDebounceRef.current.set(requestKey, { timer, resolve });
        });

        if (!isCurrent() || suppressedLinkKeysRef.current.has(requestKey)) {
          return;
        }
      }
      const parseUrl = `/api/flow/parse-url?url=${encodeURIComponent(normalized)}`;
      const authHeaders = telegramAuthHeaders();
      const res = Object.keys(authHeaders).length
        ? await fetch(parseUrl, { headers: authHeaders })
        : await fetch(parseUrl);
      const data = await readResponse(res);

      if (!isCurrent()) return;

      if (!res.ok) {
        throw new Error(data.error || 'Could not fetch link preview.');
      }

      // The parser may return a canonical destination. Keep it only when it
      // is still a safe HTTP(S) URL; otherwise retain the author's URL.
      const finalUrl =
        normalizeExtractedUrl(typeof data.url === 'string' ? data.url : '') ?? normalized;
      const finalKey = urlDedupeKey(finalUrl);

      if (
        suppressedLinkKeysRef.current.has(requestKey) ||
        suppressedLinkKeysRef.current.has(finalKey)
      ) {
        setLinks((prev) =>
          prev.filter((link) => {
            const key = urlDedupeKey(link.url);
            return key !== requestKey && key !== finalKey;
          })
        );
        return;
      }

      const preview = {
        url: finalUrl,
        canonical_url: data.canonical_url || finalUrl,
        title: data.title || finalUrl,
        description: data.description,
        image: data.image,
        image_width: data.image_width,
        image_height: data.image_height,
        site_name: data.site_name,
        favicon: data.favicon,
        domain: data.domain,
        provider: data.provider,
        imdb: data.imdb,
      };
      // The API answers 200 with a domain-only fallback when the page
      // itself could not be read; that is `partial`, not a real preview.
      const status = isBareLinkPreview(preview, finalUrl)
        ? ('partial' as const)
        : ('ready' as const);

      setLinks((prev) => {
        const result: FlowLinkAttachment[] = [];
        let placed = false;

        for (const link of prev) {
          const key = urlDedupeKey(link.url);

          if (key === requestKey || key === finalKey) {
            if (!placed) {
              result.push({ ...link, url: finalUrl, preview, status, error: null });
              placed = true;
            }

            continue;
          }

          result.push(link);
        }

        if (!placed) {
          result.push({
            id: makeId('link'),
            url: finalUrl,
            preview,
            status,
            error: null,
          });
        }

        return result;
      });
    } catch (err) {
      if (!isCurrent()) return;

      // Keep the URL as a truthful fallback attachment even if preview
      // extraction fails.
      console.warn('[useNewPostModal] Link preview failed:', err);

      if (suppressedLinkKeysRef.current.has(requestKey)) {
        setLinks((prev) =>
          prev.filter((link) => urlDedupeKey(link.url) !== requestKey)
        );
        return;
      }

      // Surface the failure on the attachment itself (with retry / publish
      // without preview), and keep any preview an earlier parse already
      // earned instead of wiping it back to the bare URL.
      setLinks((prev) =>
        prev.map((link) =>
          urlDedupeKey(link.url) === requestKey
            ? {
                ...link,
                status: 'error' as const,
                error:
                  err instanceof Error
                    ? err.message
                    : 'Could not load link preview.',
                preview: isBareLinkPreview(link.preview, link.url)
                  ? { url: link.url, title: link.url }
                  : link.preview,
              }
            : link
        )
      );
    } finally {
      if (linkRequestsRef.current.get(requestKey) === requestId) {
        linkRequestsRef.current.delete(requestKey);
      }

      pendingLinkParsesRef.current.delete(requestId);
      setIsParsingLink(pendingLinkParsesRef.current.size > 0);
    }
  }, [cancelLinkDebounce]);

  /** Re-run the parser for one attachment, without the debounce wait. */
  const retryLink = useCallback(
    (id: string) => {
      const link = links.find((candidate) => candidate.id === id);

      if (!link) return;

      void parseLink(link.url, { forceLink: true, immediate: true });
    },
    [links, parseLink]
  );

  const parseYouTube = useCallback(async (url: string) => {
    const normalized = normalizeExtractedUrl(url) ?? normalizePastedUrl(url);

    if (!normalized || !isYouTubeVideo(normalized)) {
      setError('Please enter a valid YouTube video URL.');
      return;
    }

    // Only the most recently started video request may update the composer.
    const requestId = ++youtubeRequestSeqRef.current;

    pendingYouTubeParsesRef.current.add(requestId);
    setIsParsingYouTube(true);
    setError(null);

    try {
      const parseUrl = `/api/flow/parse-url?url=${encodeURIComponent(normalized)}`;
      const authHeaders = telegramAuthHeaders();
      const res = Object.keys(authHeaders).length
        ? await fetch(parseUrl, { headers: authHeaders })
        : await fetch(parseUrl);
      const data = await readResponse(res);

      if (requestId !== youtubeRequestSeqRef.current) return;

      if (!res.ok || !data.youtube) {
        throw new Error(data.error || 'Could not load YouTube video information.');
      }

      setYoutubeMetadata(data.youtube);
      setYoutubeUrl(data.url || normalized);
      setShowYouTubeInput(false);
    } catch (err) {
      if (requestId !== youtubeRequestSeqRef.current) return;

      console.warn('[useNewPostModal] YouTube parse failed:', err);

      setError(err instanceof Error ? err.message : 'Failed to load YouTube video. Check the URL.');
    } finally {
      pendingYouTubeParsesRef.current.delete(requestId);
      setIsParsingYouTube(pendingYouTubeParsesRef.current.size > 0);
    }
  }, []);

  const handlePaste = async (event: React.ClipboardEvent) => {
    const clipboardItems = Array.from(
      event.clipboardData?.items || [],
    );

    const imageFiles: File[] = [];

    for (const clipboardItem of clipboardItems) {
      if (!clipboardItem.type.startsWith("image/")) continue;

      const file = clipboardItem.getAsFile();

      if (file) imageFiles.push(file);
    }

    if (imageFiles.length > 0) {
      event.preventDefault();
      const epoch = uploadEpochRef.current;
      const uploadId = beginImageUpload();
      setError(null);

      const uploaded: FlowImageAttachment[] = [];
      const failures: string[] = [];

      try {
        // Process every image in the clipboard, not just the first.
        for (const file of imageFiles) {
          try {
            uploaded.push(await uploadImageFile(file));
          } catch (err) {
            failures.push(
              err instanceof Error
                ? err.message
                : "Failed to upload a pasted image.",
            );
          }
        }

        if (epoch !== uploadEpochRef.current) return;

        if (uploaded.length > 0) {
          setImages((prev) => {
            const existingUrls = new Set(
              prev.map((image) => image.url),
            );

            return [
              ...prev,
              ...uploaded.filter(
                (image) => !existingUrls.has(image.url),
              ),
            ];
          });
        }

        if (failures.length > 0) {
          setError(
            `${uploaded.length} image(s) uploaded. ${failures.join(" ")}`,
          );
        }
      } finally {
        endImageUpload(uploadId);
      }

      return;
    }

    const pastedText =
      event.clipboardData?.getData("text/plain") || "";

    const { urls, textWithoutUrls: extractedText } =
      extractUrlsFromText(pastedText);

    if (urls.length === 0) return;

    // We have found one or more URLs. Handle them as attachments while
    // preserving the author's surrounding prose and punctuation.
    event.preventDefault();

    const textWithoutUrls = extractedText.replace(/[ \t]{2,}/g, " ");

    const textarea = textareaRef.current;

    if (textarea) {
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const currentText = textarea.value;

      const nextText =
        currentText.slice(0, start) +
        textWithoutUrls +
        currentText.slice(end);

      setBodyMd(nextText);

      // Restore the caret after React updates the controlled textarea.
      const nextCaret = start + textWithoutUrls.length;

      requestAnimationFrame(() => {
        const currentTextarea = textareaRef.current;

        if (currentTextarea) {
          currentTextarea.focus();
          currentTextarea.setSelectionRange(nextCaret, nextCaret);
        }
      });
    } else if (textWithoutUrls) {
      setBodyMd((prev) => prev + textWithoutUrls);
    }

    // Capture the current attachment once: state updates inside this loop do
    // not refresh the closure, so a local flag keeps the first video.
    let hasYouTubeAttachment = Boolean(youtubeUrl || youtubeMetadata);

    // Attachments insert synchronously in paste order; their debounced
    // preview requests then run in parallel instead of queueing behind
    // each other.
    const pendingParses: Promise<void>[] = [];

    for (const url of urls) {
      if (isProbablyImageUrl(url)) {
        setImages((prev) =>
          prev.some((image) => image.url === url)
            ? prev
            : [
                ...prev,
                {
                  id: makeId("image-url"),
                  url,
                  name: "Linked image",
                },
              ],
        );
      } else if (isYouTubeVideo(url)) {
        // The composer supports one YouTube attachment at a time.
        // Keep the first video and process other URLs as links.
        if (!hasYouTubeAttachment) {
          hasYouTubeAttachment = true;
          pendingParses.push(parseYouTube(url));
        } else {
          pendingParses.push(parseLink(url, { forceLink: true }));
        }
      } else {
        pendingParses.push(parseLink(url));
      }
    }

    await Promise.all(pendingParses);
  };

  /**
   * Typed URLs become attachments as soon as the author delimits them with a
   * space or a newline. The text itself is never reinterpreted mid-token, so
   * editing a URL path is not interrupted.
   */
  const handleBodyChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value;
    const caret = event.target.selectionStart ?? next.length;
    const previous = bodyMd;

    if (next.length > previous.length) {
      let start = 0;

      while (
        start < previous.length &&
        start < next.length &&
        previous[start] === next[start]
      ) {
        start += 1;
      }

      let previousEnd = previous.length;
      let nextEnd = next.length;

      while (
        previousEnd > start &&
        nextEnd > start &&
        previous[previousEnd - 1] === next[nextEnd - 1]
      ) {
        previousEnd -= 1;
        nextEnd -= 1;
      }

      const inserted = next.slice(start, nextEnd);

      if (/\s/.test(inserted)) {
        const detected = completeUrlEndingBefore(next, caret);

        if (detected) {
          const nextText =
            next.slice(0, detected.start) + next.slice(detected.end);

          setBodyMd(nextText);

          requestAnimationFrame(() => {
            const textarea = textareaRef.current;

            if (textarea) {
              textarea.focus();
              textarea.setSelectionRange(detected.start, detected.start);
            }
          });

          void parseLink(detected.url);
          return;
        }
      }
    }

    setBodyMd(next);
  };

  const finish = useCallback(async () => {
    if (!canPost || !canSubmit) return;

    setIsPublishing(true);
    setError(null);
    setSaveState("publishing");

    try {
      // Final safety net for a URL typed without a trailing delimiter. Only
      // standalone tokens are promoted, so Markdown links and quoted URLs stay
      // exactly as authored. The URL is never discarded, even when its preview
      // has not finished loading.
      const typedUrls = extractStandaloneUrlsFromText(bodyMd);
      const cleanedBody = typedUrls.urls.length
        ? typedUrls.textWithoutUrls.replace(/[ \t]{2,}/g, " ")
        : bodyMd;
      const publishedBodyMd = cleanedBody.trim() ? cleanedBody : "";

      const imageUrls = Array.from(
        new Set(
          images
            .map((image) => image.url.trim())
            .filter(Boolean),
        ),
      );

      const metadata: Record<string, unknown> = {
        ...(item?.metadata &&
        typeof item.metadata === "object"
          ? item.metadata
          : {}),
      };

      if (imageUrls.length > 0) {
        metadata.images = imageUrls;
        // Legacy fields keep older renderers working.
        metadata.image = imageUrls[0];
        metadata.public_url = imageUrls[0];
      } else {
        delete metadata.images;
        delete metadata.image;
        delete metadata.public_url;
        delete metadata.image_url;
        delete metadata.imageUrl;
        delete metadata.og_image;
        delete metadata.ogImage;
        delete metadata.thumbnail_url;
        delete metadata.thumbnailUrl;
      }

      if (youtubeMetadata) {
        metadata.youtube = youtubeMetadata;
      } else {
        delete metadata.youtube;
      }

      // Normalize once more at the serialization boundary. Unsafe or invalid
      // links are dropped, and the same destination cannot be written twice
      // because of a trailing slash or surrounding punctuation.
      const serializedLinks: FlowLinkAttachment[] = [];
      const serializedLinkKeys = new Set<string>();
      const linkCandidates: FlowLinkAttachment[] = [...links];

      for (const url of typedUrls.urls) {
        const key = urlDedupeKey(url);

        if (
          serializedLinkKeys.has(key) ||
          linkCandidates.some((link) => urlDedupeKey(link.url) === key)
        ) {
          continue;
        }

        linkCandidates.push({
          id: makeId("link"),
          url,
          preview: { url },
        });
      }

      for (const link of linkCandidates) {
        const url = normalizeExtractedUrl(link.url);

        if (!url) continue;

        const key = urlDedupeKey(url);

        if (serializedLinkKeys.has(key)) continue;

        serializedLinkKeys.add(key);
        serializedLinks.push({
          ...link,
          url,
          preview: {
            ...link.preview,
            url,
          },
        });
      }

      const linkPreviews = serializedLinks.map((link) => ({
        ...link.preview,
        url: link.url,
      }));

      if (linkPreviews.length > 0) {
        metadata.link_previews = linkPreviews;
        metadata.link_preview = linkPreviews[0];
      } else {
        delete metadata.link_previews;
        delete metadata.link_preview;
      }

      // The composer now owns the complete link list. Clear legacy aliases so
      // a removed link cannot reappear from an older metadata shape.
      delete metadata.linkPreviews;
      delete metadata.linkPreview;
      delete metadata.links;

      const primarySourceUrl =
        serializedLinks[0]?.url ||
        (youtubeMetadata?.video_id
          ? `https://www.youtube.com/watch?v=${youtubeMetadata.video_id}`
          : normalizeExtractedUrl(youtubeUrl) || null);

      const determinedType =
        publishedBodyMd.trim().length > 180
          ? "article"
          : youtubeMetadata || youtubeUrl
            ? "video"
            : imageUrls.length > 0
              ? "photo"
              : serializedLinks.length > 0
                ? "link"
                : "note";

      // The composer has no separate title field. A stored title is kept when
      // it was authored manually; generated titles are recalculated by the
      // server from the edited content instead of becoming stale.
      const titleSource =
        item?.metadata && typeof item.metadata === 'object'
          ? item.metadata.title_source
          : null;
      const titleWasGenerated =
        titleSource === 'heading' ||
        titleSource === 'body' ||
        titleSource === 'generated' ||
        titleSource === 'fallback' ||
        titleSource === 'link' ||
        titleSource === 'youtube' ||
        titleSource === 'image';

      // Link preview titles belong to the destination. They may title a
      // link-type publication, but they must never become the title of an
      // article, note, photo or quote. For those the server derives the title
      // from the author's text (or the existing fallback rules).
      const postTitle = isEditing
        ? titleWasGenerated
          ? null
          : title.trim() || null
        : determinedType === "link"
          ? linkPreviews[0]?.title || null
          : determinedType === "video"
            ? youtubeMetadata?.title || null
            : null;

      // A new post carries the language of the edition that opened the
      // composer. Photos have no body text to detect from, so this context is
      // the only reliable signal for them. Edits deliberately omit `lang` so
      // opening an older publication never changes its stored language.
      const composerLanguage = resolveFlowComposerLanguage({
        explicit: lang,
        text: publishedBodyMd,
        pathname:
          typeof window !== "undefined"
            ? window.location.pathname
            : null,
        storedChoice: readStoredLanguageChoice(),
        browserLanguage:
          typeof navigator !== "undefined"
            ? navigator.language
            : null,
      });

      const payload = {
        title: postTitle,
        body_md: publishedBodyMd,
        source_url: primarySourceUrl,
        type: determinedType,
        status: "published",
        visibility: "public",
        ...(isEditing ? {} : { lang: composerLanguage }),
        metadata,
      };

      const endpoint =
        isEditing && itemId
          ? `/api/flow/items/${encodeURIComponent(itemId)}`
          : "/api/flow/items";

      const res = await fetch(endpoint, {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...telegramAuthHeaders(),
        },
        body: JSON.stringify(payload),
      });

      const data = await readResponse(res);

      if (!res.ok || data.error) {
        throw new Error(
          data.error ||
            data.details ||
            "Failed to save Flow post.",
        );
      }

      setSaveState("saved");

      // Creation returns before external channels finish. Publish the item and
      // the (possibly pending) channel state so the owner gets one truthful
      // receipt without adding a step to the composer. Drafts and private
      // items are not distributed, so they produce no channel receipt.
      if (
        !isEditing &&
        typeof window !== "undefined" &&
        (data.crosspostPending === true || Boolean(data.crosspost))
      ) {
        window.dispatchEvent(
          new CustomEvent("flow:published", {
            detail: {
              item: data.item,
              crosspost: data.crosspost ?? null,
              pending: data.crosspostPending === true,
            },
          }),
        );
      }

      onCreated?.(data.item, data.crosspost);
      onClose();
    } catch (err) {
      console.error("[useNewPostModal] Save error:", err);

      setError(
        err instanceof Error
          ? err.message
          : "Failed to publish Flow post.",
      );

      setSaveState("idle");
    } finally {
      setIsPublishing(false);
    }
  }, [
    canPost,
    canSubmit,
    images,
    item,
    youtubeMetadata,
    youtubeUrl,
    links,
    bodyMd,
    title,
    isEditing,
    itemId,
    lang,
    onCreated,
    onClose,
  ]);

  const clearDraft = async () => {
    setIsClearing(true);

    try {
      // Clearing is terminal for any request started before it.
      linkEpochRef.current += 1;
      youtubeRequestSeqRef.current += 1;
      uploadEpochRef.current += 1;
      linkRequestsRef.current.clear();
      suppressedLinkKeysRef.current.clear();
      cancelLinkDebounce();
      pendingLinkParsesRef.current.clear();
      pendingYouTubeParsesRef.current.clear();
      pendingUploadsRef.current.clear();

      setTitle("");
      setBodyMd("");
      setLinks([]);
      setYoutubeUrl("");
      setYoutubeMetadata(null);
      setImages([]);
      setShowLinkInput(false);
      setShowYouTubeInput(false);
      setError(null);
      setIsParsingLink(false);
      setIsParsingYouTube(false);
      setIsUploadingImage(false);
    } finally {
      setIsClearing(false);
    }
  };

  const handleClose = useCallback(async () => {
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (busy) return;

        event.preventDefault();
        void handleClose();
        return;
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        event.key === "Enter"
      ) {
        if (busy || isClearing) return;

        event.preventDefault();
        void finish();
      }
    };

    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [busy, finish, handleClose, isClearing, open]);

  // Classification is saved through its own endpoint; mirror it into the
  // loaded item so a later composer Save (which sends complete metadata)
  // does not overwrite it with the stale copy.
  const applyClassification = useCallback(
    (classification: FlowClassification) => {
      setItem((current: any) =>
        current
          ? {
              ...current,
              metadata: applyFlowClassification(
                current.metadata,
                classification
              ),
            }
          : current
      );
    },
    []
  );

  return {
    item,
    applyClassification,
    title,
    setTitle,
    bodyMd,
    setBodyMd,
    links,
    parseLink,
    retryLink,
    acceptLinkWithoutPreview,
    removeLink,
    showLinkInput,
    setShowLinkInput,
    youtubeUrl,
    setYoutubeUrl,
    youtubeMetadata,
    parseYouTube,
    removeYouTube,
    showYouTubeInput,
    setShowYouTubeInput,
    images,
    removeImage,
    handleImageUpload,
    saveState,
    error,
    isInitializing,
    isParsingLink,
    isParsingYouTube,
    isUploadingImage,
    isPublishing,
    isClearing,
    isEditing,
    canClear,
    canPost,
    canSubmit,
    busy,
    fileRef,
    textareaRef,
    handleBodyChange,
    handlePaste,
    finish,
    clearDraft,
    handleClose,
  };
}
