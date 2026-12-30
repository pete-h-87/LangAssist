const MAX_CONTEXT = 500; // Characters kept on each side of the word in very long sentences.

let modal = null;

document.addEventListener("dblclick", async (event) => {
  // Never read from form fields or editors.
  const target = event.composedPath()[0];
  if (!(target instanceof Element) || target.closest("input, textarea") || target.isContentEditable) return;
  if (modal?.contains(event.target)) return;

  const selection = window.getSelection();
  const word = selection.toString().trim();
  if (!selection.rangeCount || !/\p{L}/u.test(word)) return;

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  const context = getSentence(range, word);

  let show;
  try {
    const { enabled } = await chrome.storage.sync.get({ enabled: true });
    if (!enabled) return;
    show = openModal(word, rect);
    const result = await chrome.runtime.sendMessage({ type: "TRANSLATE", word, ...context });
    show(result.translation ?? result.error, Boolean(result.error));
  } catch {
    // Happens when the extension was reloaded after this page was opened.
    show ??= openModal(word, rect);
    show("LangAssist was updated. Refresh this page and try again.", true);
  }
});

document.addEventListener("mouseup", async (event) => {
  if (modal?.contains(event.target)) return;

  const selection = window.getSelection();
  const phrase = selection.toString().trim();

  // Only handle multi-word phrases here; single words are handled by dblclick.
  if (!selection.rangeCount || !phrase.includes(" ") || !/\p{L}/u.test(phrase)) return;

  const target = event.composedPath()[0];
  if (!(target instanceof Element) || target.closest("input, textarea") || target.isContentEditable) return;

  const range = selection.getRangeAt(0);
  const rect = range.getBoundingClientRect();
  const context = getSentence(range, phrase);

  let show;
  try {
    const { enabled } = await chrome.storage.sync.get({ enabled: true });
    if (!enabled) return;
    show = openModal(phrase, rect);
    const result = await chrome.runtime.sendMessage({ type: "TRANSLATE", word: phrase, ...context });
    show(result.translation ?? result.error, Boolean(result.error));
  } catch {
    show ??= openModal(phrase, rect);
    show("LangAssist was updated. Refresh this page and try again.", true);
  }
});

document.addEventListener("mousedown", (event) => {
  if (modal && !modal.contains(event.target)) closeModal();
}, true);

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") closeModal();
}, true);

/** Returns the sentence around the range, and the word's index within it. */
function getSentence(range, word) {
  const fallback = { sentence: word, index: 0 };
  const start = range.startContainer;
  if (start.nodeType !== Node.TEXT_NODE) return fallback;

  let block = start.parentElement;
  while (block?.parentElement && !isBlock(block)) block = block.parentElement;
  if (!block) return fallback;

  let text = "";
  let offset = -1;
  const visit = (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node === start) offset = text.length + range.startOffset;
      // Line breaks in HTML source aren't sentence breaks. Lengths must not change here.
      text += node.data.replace(/\s/g, " ");
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      if (node.matches("script, style, noscript")) return;
      const breaks = node.matches("br") || isBlock(node);
      if (breaks) text += "\n";
      node.childNodes.forEach(visit);
      if (breaks) text += "\n";
    }
  };
  block.childNodes.forEach(visit);

  if (offset < 0) return fallback;
  offset = text.indexOf(word, offset);
  if (offset < 0) return fallback;

  const segmenter = new Intl.Segmenter(pageLocale(), {
    granularity: "sentence",
  });
  const { segment, index: segmentStart } = segmenter.segment(text).containing(offset);
  const index = offset - segmentStart;
  const from = Math.max(0, index - MAX_CONTEXT);
  return {
    sentence: segment.slice(from, index + word.length + MAX_CONTEXT),
    index: index - from,
  };
}

function isBlock(element) {
  return !/^(inline|contents|ruby|none)/.test(getComputedStyle(element).display);
}

function pageLocale() {
  try {
    return Intl.getCanonicalLocales(document.documentElement.lang)[0];
  } catch {
    return undefined; // Missing or invalid lang attribute.
  }
}

/** Opens the modal in a loading state and returns a function that fills in the result. */
function openModal(word, rect) {
  closeModal();
  const host = document.createElement("div");
  host.style.cssText = "all: initial; position: absolute; z-index: 2147483647;";

  // The shadow root isolates our styles from the page's.
  const root = host.attachShadow({ mode: "closed" });
  root.innerHTML = `
    <style>
      .modal {
        box-sizing: border-box; width: max-content; min-width: 140px; max-width: 300px;
        padding: 10px 14px; border: 1px solid #d5d7db; border-radius: 10px;
        background: #fff; color: #1b1d21; box-shadow: 0 6px 24px rgb(0 0 0 / 0.18);
        font: 16px/1.4 system-ui, sans-serif; overflow-wrap: anywhere;
      }
      .word { color: #62666d; font-size: 13px; }
      .result { font-weight: 600; }
      .result.error { color: #b3261e; font-size: 14px; font-weight: 400; }
      @media (prefers-color-scheme: dark) {
        .modal { background: #25272b; color: #f1f2f4; border-color: #44474d; }
        .word { color: #a9adb5; }
        .result.error { color: #ffb4ab; }
      }
    </style>
    <div class="modal" role="dialog" aria-label="Translation">
      <div class="word"></div>
      <div class="result" role="status">Translating…</div>
    </div>`;
  root.querySelector(".word").textContent = word;
  const result = root.querySelector(".result");

  const top = rect.top + scrollY;
  const bottom = rect.bottom + scrollY;
  const left = rect.left + scrollX;
  const place = () => {
    const { width, height } = host.getBoundingClientRect();
    const viewWidth = document.documentElement.clientWidth;
    const fitsBelow = bottom + 8 + height <= scrollY + innerHeight;
    const y = fitsBelow || top - 8 - height < scrollY ? bottom + 8 : top - 8 - height;
    const x = Math.max(scrollX + 8, Math.min(left, scrollX + viewWidth - width - 8));
    host.style.top = `${y}px`;
    host.style.left = `${x}px`;
  };

  document.documentElement.append(host);
  modal = host;
  place();

  return (text, isError) => {
    if (modal !== host) return; // Closed, or replaced by a newer word.
    result.textContent = text;
    result.classList.toggle("error", isError);
    place();
  };
}

function closeModal() {
  modal?.remove();
  modal = null;
}
