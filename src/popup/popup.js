const form = document.querySelector("#settings");
const enabledInput = document.querySelector("#enabled");
const enabledLabel = document.querySelector("#enabled-label");
const languageInput = document.querySelector("#target-language");
const apiKeyInput = document.querySelector("#api-key");
const status = document.querySelector("#status");

const settings = await chrome.storage.sync.get({ enabled: true, targetLanguage: "English" });
// The key lives in storage.local so it isn't synced to other devices.
const { apiKey = "" } = await chrome.storage.local.get("apiKey");
showEnabled(settings.enabled);
languageInput.value = settings.targetLanguage;
apiKeyInput.value = apiKey;

// The switch applies immediately; the other settings wait for Save.
enabledInput.addEventListener("change", () => {
  showEnabled(enabledInput.checked);
  chrome.storage.sync.set({ enabled: enabledInput.checked });
});

// Stay in step if the keyboard shortcut is used while the popup is open.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.enabled) showEnabled(changes.enabled.newValue ?? true);
});

function showEnabled(enabled) {
  enabledInput.checked = enabled;
  enabledLabel.textContent = enabled ? "On" : "Off";
}

form.addEventListener("input", () => {
  status.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await chrome.storage.sync.set({ targetLanguage: languageInput.value.trim() });
  await chrome.storage.local.set({ apiKey: apiKeyInput.value.trim() });
  status.textContent = "Saved.";
});
