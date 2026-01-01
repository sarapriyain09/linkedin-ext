type ProspectStatus = "saved" | "contacted" | "replied" | "archived";

type ProfileExperience = {
  title: string;
  company: string;
  start: string;
  end: string;
  description: string;
};

type CapturedProfile = {
  source: "linkedin";
  profileUrl: string;
  name: string;
  headline: string;
  location: string;
  email: string;
  about: string;
  experience: ProfileExperience[];
  skills: string[];
};

type ProspectRecord = CapturedProfile & {
  id: string;
  tags: string[];
  status: ProspectStatus;
  aiSummary: {
    oneLine: string;
    bullets: string[];
    topSkills: string[];
  };
  notes: string;
  createdAt: string;
  updatedAt: string;
};

const CONTEXT_MENU_ID = "personal-crm-save";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: CONTEXT_MENU_ID,
    title: "Save to Personal CRM",
    contexts: ["page"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_ID || !tab?.id) {
    return;
  }
  if (!tab.url || !tab.url.includes("linkedin.com")) {
    console.warn("Context menu capture is limited to LinkedIn profiles.");
    return;
  }

  try {
    const payload = await captureProfile(tab.id);
    if (!payload) {
      return;
    }
    await persistProspect(payload);
    await chrome.action.setBadgeText({ text: "✓", tabId: tab.id });
    setTimeout(() => {
      chrome.action.setBadgeText({ text: "", tabId: tab.id }).catch(() => undefined);
    }, 2000);
  } catch (error) {
    console.error("Failed to save profile", error);
  }
});

async function captureProfile(tabId: number): Promise<CapturedProfile | undefined> {
  await ensureContentScript(tabId);
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(
      tabId,
      { type: "CAPTURE_PROFILE" },
      (response) => {
        if (chrome.runtime.lastError) {
          reject(chrome.runtime.lastError);
          return;
        }
        if (!response?.ok) {
          reject(response?.error ?? new Error("Unknown capture error"));
          return;
        }
        resolve(response.payload as CapturedProfile);
      }
    );
  });
}

async function persistProspect(profile: CapturedProfile): Promise<void> {
  const record: ProspectRecord = {
    ...profile,
    id: crypto.randomUUID(),
    tags: [],
    status: "saved",
    aiSummary: { oneLine: "", bullets: [], topSkills: [] },
    notes: "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  const { prospects = [] } = await chrome.storage.local.get("prospects");
  const deduped = prospects.filter((item: ProspectRecord) => item.profileUrl !== record.profileUrl);
  deduped.push(record);
  await chrome.storage.local.set({ prospects: deduped });
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["contentScript.js"]
    });
  } catch (error) {
    console.error("Unable to inject content script", error);
    throw error;
  }
}
