const form = document.querySelector("#settings");
const enabledInput = document.querySelector("#enabled");
const languageInput = document.querySelector("#target-language");
const apiKeyInput = document.querySelector("#api-key");
const status = document.querySelector("#status");

const settings = await chrome.storage.sync.get({ enabled: true, targetLanguage: "English" });
// The key lives in storage.local so it isn't synced to other devices.
const { apiKey = "" } = await chrome.storage.local.get("apiKey");
enabledInput.checked = settings.enabled;
languageInput.value = settings.targetLanguage;
apiKeyInput.value = apiKey;

form.addEventListener("input", () => {
  status.textContent = "";
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  await chrome.storage.sync.set({
    enabled: enabledInput.checked,
    targetLanguage: languageInput.value.trim(),
  });
  await chrome.storage.local.set({ apiKey: apiKeyInput.value.trim() });
  status.textContent = "Saved.";
});
