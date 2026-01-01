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

type FormElements = {
  captureBtn: HTMLButtonElement;
  saveBtn: HTMLButtonElement;
  exportBtn: HTMLButtonElement;
  nameInput: HTMLInputElement;
  headlineInput: HTMLInputElement;
  locationInput: HTMLInputElement;
  emailInput: HTMLInputElement;
  urlInput: HTMLInputElement;
  aboutInput: HTMLTextAreaElement;
  skillsInput: HTMLInputElement;
  tagsInput: HTMLInputElement;
  statusSelect: HTMLSelectElement;
  notesInput: HTMLTextAreaElement;
  messageEl: HTMLDivElement;
  experienceList: HTMLUListElement;
  skillsList: HTMLDivElement;
  prospectsContainer: HTMLDivElement;
};

const state = {
  currentProfile: null as CapturedProfile | null,
  currentRecordId: null as string | null,
  experienceBuffer: [] as ProfileExperience[]
};

document.addEventListener("DOMContentLoaded", async () => {
  const elements = bindElements();
  wireEventHandlers(elements);
  await refreshProspectList(elements);
  updatePreview(elements);
});

function bindElements(): FormElements {
  const lookup = <T extends HTMLElement>(id: string): T => {
    const el = document.getElementById(id);
    if (!el) {
      throw new Error(`Missing element: ${id}`);
    }
    return el as T;
  };

  return {
    captureBtn: lookup<HTMLButtonElement>("capture-btn"),
    saveBtn: lookup<HTMLButtonElement>("save-btn"),
    exportBtn: lookup<HTMLButtonElement>("export-btn"),
    nameInput: lookup<HTMLInputElement>("name-input"),
    headlineInput: lookup<HTMLInputElement>("headline-input"),
    locationInput: lookup<HTMLInputElement>("location-input"),
    emailInput: lookup<HTMLInputElement>("email-input"),
    urlInput: lookup<HTMLInputElement>("url-input"),
    aboutInput: lookup<HTMLTextAreaElement>("about-input"),
    skillsInput: lookup<HTMLInputElement>("skills-input"),
    tagsInput: lookup<HTMLInputElement>("tags-input"),
    statusSelect: lookup<HTMLSelectElement>("status-select"),
    notesInput: lookup<HTMLTextAreaElement>("notes-input"),
    messageEl: lookup<HTMLDivElement>("status-message"),
    experienceList: lookup<HTMLUListElement>("experience-list"),
    skillsList: lookup<HTMLDivElement>("skills-preview"),
    prospectsContainer: lookup<HTMLDivElement>("prospect-list")
  };
}

function wireEventHandlers(elements: FormElements): void {
  elements.captureBtn.addEventListener("click", async () => {
    try {
      setMessage(elements, "Capturing profile...", "info");
      const payload = await captureActiveTab();
      state.currentProfile = payload;
      state.currentRecordId = null;
      state.experienceBuffer = payload.experience;
      hydrateForm(elements, payload);
      updatePreview(elements);
      setMessage(elements, "Profile captured. Review before saving.", "success");
    } catch (error) {
      setMessage(elements, (error as Error).message ?? "Failed to capture profile", "error");
    }
  });

  elements.saveBtn.addEventListener("click", async () => {
    try {
      const record = await buildRecordFromForm(elements);
      await persistRecord(record);
      state.currentRecordId = record.id;
      await refreshProspectList(elements);
      setMessage(elements, "Saved locally.", "success");
    } catch (error) {
      setMessage(elements, (error as Error).message ?? "Unable to save", "error");
    }
  });

  elements.exportBtn.addEventListener("click", async () => {
    const { prospects = [] } = await chrome.storage.local.get("prospects");
    if (!prospects.length) {
      setMessage(elements, "Nothing to export yet.", "info");
      return;
    }
    const csv = prospectsToCsv(prospects as ProspectRecord[]);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `personal-crm-${Date.now()}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage(elements, "CSV exported.", "success");
  });

  [
    elements.nameInput,
    elements.headlineInput,
    elements.locationInput,
    elements.emailInput,
    elements.urlInput,
    elements.aboutInput,
    elements.skillsInput,
    elements.tagsInput,
    elements.statusSelect,
    elements.notesInput
  ].forEach((input) => {
    input.addEventListener("input", () => updatePreview(elements));
  });
}

async function captureActiveTab(): Promise<CapturedProfile> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || tab.id === undefined) {
    throw new Error("No active tab detected.");
  }
  if (!tab.url || !tab.url.includes("linkedin.com")) {
    throw new Error("Open a LinkedIn profile before capturing.");
  }
  await ensureContentScript(tab.id);
  const tabId = tab.id;
  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tabId, { type: "CAPTURE_PROFILE" }, (response) => {
      if (chrome.runtime.lastError) {
        reject(chrome.runtime.lastError);
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error ?? "Capture failed"));
        return;
      }
      resolve(response.payload as CapturedProfile);
    });
  });
}

function hydrateForm(elements: FormElements, profile: CapturedProfile): void {
  elements.nameInput.value = profile.name;
  elements.headlineInput.value = profile.headline;
  elements.locationInput.value = profile.location;
  elements.emailInput.value = profile.email;
  elements.urlInput.value = profile.profileUrl;
  elements.aboutInput.value = profile.about;
  elements.skillsInput.value = profile.skills.join(", ");
  elements.tagsInput.value = "";
  elements.notesInput.value = "";
  elements.statusSelect.value = "saved";
  renderExperience(elements);
  renderSkills(elements);
}

async function buildRecordFromForm(elements: FormElements): Promise<ProspectRecord> {
  const now = new Date().toISOString();
  const existingProspects: ProspectRecord[] = (await chrome.storage.local.get("prospects")).prospects ?? [];
  const recordId = state.currentRecordId ?? crypto.randomUUID();
  const prior = existingProspects.find((entry) => entry.id === recordId);

  const baseProfile: CapturedProfile = {
    source: "linkedin",
    profileUrl: elements.urlInput.value.trim(),
    name: elements.nameInput.value.trim(),
    headline: elements.headlineInput.value.trim(),
    location: elements.locationInput.value.trim(),
    email: elements.emailInput.value.trim(),
    about: elements.aboutInput.value.trim(),
    experience: state.experienceBuffer,
    skills: parseCommaList(elements.skillsInput.value)
  };

  if (!baseProfile.profileUrl) {
    throw new Error("Profile URL is required.");
  }

  return {
    ...baseProfile,
    id: recordId,
    tags: parseCommaList(elements.tagsInput.value),
    status: elements.statusSelect.value as ProspectStatus,
    aiSummary: prior?.aiSummary ?? { oneLine: "", bullets: [], topSkills: [] },
    notes: elements.notesInput.value.trim(),
    createdAt: prior?.createdAt ?? now,
    updatedAt: now
  };
}

async function persistRecord(record: ProspectRecord): Promise<void> {
  const { prospects = [] } = await chrome.storage.local.get("prospects");
  const filtered = (prospects as ProspectRecord[]).filter((entry) => entry.id !== record.id);
  filtered.push(record);
  await chrome.storage.local.set({ prospects: filtered });
}

async function refreshProspectList(elements: FormElements): Promise<void> {
  const { prospects = [] } = await chrome.storage.local.get("prospects");
  const list = (prospects as ProspectRecord[]).slice(-5).reverse();
  elements.prospectsContainer.innerHTML = "";
  list.forEach((prospect) => {
    const tile = document.createElement("article");
    tile.className = "prospect-tile";
    tile.dataset.id = prospect.id;
    tile.innerHTML = `
      <header>
        <strong>${escapeHtml(prospect.name || "Untitled")}</strong>
        <span>${escapeHtml(prospect.status)}</span>
      </header>
      <p>${escapeHtml(prospect.headline)}</p>
      <small>${new Date(prospect.updatedAt).toLocaleDateString()}</small>
    `;
    tile.addEventListener("click", () => loadRecordIntoForm(elements, prospect));
    elements.prospectsContainer.appendChild(tile);
  });
}

function loadRecordIntoForm(elements: FormElements, record: ProspectRecord): void {
  state.currentProfile = record;
  state.currentRecordId = record.id;
  state.experienceBuffer = record.experience;
  elements.nameInput.value = record.name;
  elements.headlineInput.value = record.headline;
  elements.locationInput.value = record.location;
  elements.emailInput.value = record.email;
  elements.urlInput.value = record.profileUrl;
  elements.aboutInput.value = record.about;
  elements.skillsInput.value = record.skills.join(", ");
  elements.tagsInput.value = record.tags.join(", ");
  elements.notesInput.value = record.notes;
  elements.statusSelect.value = record.status;
  renderExperience(elements);
  renderSkills(elements);
  updatePreview(elements);
}

function renderExperience(elements: FormElements): void {
  elements.experienceList.innerHTML = "";
  state.experienceBuffer.forEach((exp) => {
    const item = document.createElement("li");
    const timeRange = [exp.start, exp.end].filter(Boolean).join(" - ");
    item.innerHTML = `
      <div>
        <strong>${escapeHtml(exp.title)}</strong>
        <span>${escapeHtml(exp.company)}</span>
      </div>
      <small>${escapeHtml(timeRange)}</small>
      <p>${escapeHtml(exp.description)}</p>
    `;
    elements.experienceList.appendChild(item);
  });
}

function renderSkills(elements: FormElements): void {
  elements.skillsList.innerHTML = "";
  const skills = parseCommaList(elements.skillsInput.value);
  skills.forEach((skill) => {
    const chip = document.createElement("span");
    chip.className = "chip";
    chip.textContent = skill;
    elements.skillsList.appendChild(chip);
  });
}

function updatePreview(elements: FormElements): void {
  renderExperience(elements);
  renderSkills(elements);
}

function parseCommaList(value: string): string[] {
  return value
    .split(",")
    .map((chunk) => chunk.trim())
    .filter(Boolean);
}

function setMessage(elements: FormElements, text: string, tone: "success" | "error" | "info"): void {
  elements.messageEl.textContent = text;
  elements.messageEl.dataset.tone = tone;
}

function prospectsToCsv(prospects: ProspectRecord[]): string {
  const headers = [
    "id",
    "name",
    "headline",
    "profileUrl",
    "email",
    "status",
    "tags",
    "skills",
    "notes",
    "createdAt",
    "updatedAt"
  ];
  const rows = prospects.map((prospect) => [
    prospect.id,
    prospect.name,
    prospect.headline,
    prospect.profileUrl,
    prospect.email,
    prospect.status,
    prospect.tags.join("|"),
    prospect.skills.join("|"),
    prospect.notes.replace(/\n/g, " "),
    prospect.createdAt,
    prospect.updatedAt
  ]);

  return [headers, ...rows]
    .map((row) => row
      .map((value) => {
        const safe = String(value ?? "");
        return `"${safe.replace(/"/g, '""')}"`;
      })
      .join(","))
    .join("\n");
}

function escapeHtml(value: string | undefined): string {
  const element = document.createElement("div");
  element.innerText = value ?? "";
  return element.innerHTML;
}

async function ensureContentScript(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["contentScript.js"]
    });
  } catch (error) {
    throw new Error("Unable to inject capture script. Refresh the LinkedIn tab and try again.");
  }
}

export {};
