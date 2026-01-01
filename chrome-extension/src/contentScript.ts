(() => {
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

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type !== "CAPTURE_PROFILE") {
      return false;
    }

    (async () => {
      try {
        const payload = await scrapeProfile();
        sendResponse({ ok: true, payload });
      } catch (error) {
        sendResponse({ ok: false, error: (error as Error).message });
      }
    })();

    return true;
  });

  async function scrapeProfile(): Promise<CapturedProfile> {
    await maybeExposeContactInfo();
    return {
      source: "linkedin",
      profileUrl: window.location.href,
      name: readText([
        ".pv-text-details__left-panel h1",
        "div.ph5 h1",
        "main section h1"
      ]),
      headline: readText([
        ".pv-text-details__left-panel .text-body-medium",
        "div.ph5 h2",
        "main section h2"
      ]),
      location: readText([
        ".pv-text-details__left-panel .text-body-small.inline",
        "div.ph5 span.text-body-small",
        "main section span.text-body-small"
      ]),
      email: extractEmail(),
      about: readSectionText([
        "section.pv-about-section"
      ], "about"),
      experience: collectExperience(),
      skills: collectSkills()
    };
  }

  function readText(selectors: string[]): string {
    for (const selector of selectors) {
      const el = document.querySelector<HTMLElement>(selector);
      const text = el?.innerText?.trim();
      if (text) {
        return text;
      }
    }
    return "";
  }

  function readSectionText(selectors: string[], headingKeyword?: string): string {
    for (const selector of selectors) {
      const section = document.querySelector<HTMLElement>(selector);
      if (!section) {
        continue;
      }
      const paragraphs = Array.from(section.querySelectorAll<HTMLElement>("p"));
      const text = paragraphs.map((p) => p.innerText.trim()).filter(Boolean).join("\n");
      if (text) {
        return text;
      }
    }
    if (headingKeyword) {
      const section = findSectionByHeading(headingKeyword);
      if (section) {
        const text = Array.from(section.querySelectorAll<HTMLElement>("p"))
          .map((p) => p.innerText.trim())
          .filter(Boolean)
          .join("\n");
        if (text) {
          return text;
        }
      }
    }
    return "";
  }

  function collectExperience(): ProfileExperience[] {
    const section = findSectionByHeading("experience");
    if (!section) {
      return [];
    }

    const items: ProfileExperience[] = [];
    const roles = section.querySelectorAll<HTMLElement>("li");
    roles.forEach((role) => {
      const title = role.querySelector<HTMLElement>(".t-bold")?.innerText.trim() ?? "";
      const company = role.querySelector<HTMLElement>(".t-normal")?.innerText.trim() ?? "";
      const timeRange = role.querySelector<HTMLElement>(".pvs-entity__caption-wrapper")?.innerText.trim() ?? "";
      const [start = "", end = ""] = timeRange.split(" - ").map((part) => part.trim());
      const description = role.querySelector<HTMLElement>(".pv-shared-text-with-see-more")?.innerText.trim() ?? "";

      if (title || company) {
        items.push({ title, company, start, end, description });
      }
    });

    return items.slice(0, 10);
  }

  function collectSkills(): string[] {
    const section = findSectionByHeading("skills");
    if (!section) {
      return [];
    }

    return Array.from(section.querySelectorAll<HTMLElement>("li span"))
      .map((node) => node.innerText.trim())
      .filter(Boolean)
      .slice(0, 15);
  }

  async function maybeExposeContactInfo(): Promise<void> {
    if (document.querySelector('a[href^="mailto:"]')) {
      return;
    }

    const trigger = document.querySelector<HTMLElement>(
      'a[href*="overlay/contact-info"], button[data-control-name="contact_see_more"], button[aria-label*="contact information"]'
    );
    if (!trigger) {
      return;
    }

    trigger.click();
    await waitForElement(() => document.querySelector('section.pv-contact-info__contact-type.ci-email a[href^="mailto:"]'), 2000);
  }

  async function waitForElement<T extends Element>(resolver: () => T | null, timeoutMs = 1500, pollMs = 100): Promise<T | null> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const node = resolver();
      if (node) {
        return node;
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
    return null;
  }

  function extractEmail(): string {
    const modalEmail = document.querySelector<HTMLAnchorElement>('section.pv-contact-info__contact-type.ci-email a[href^="mailto:"]');
    if (modalEmail) {
      return cleanEmail(modalEmail.getAttribute("href") ?? "");
    }

    const mailto = document.querySelector<HTMLAnchorElement>('a[href^="mailto:"]');
    if (mailto) {
      return cleanEmail(mailto.getAttribute("href") ?? "");
    }

    const contactChip = Array.from(document.querySelectorAll<HTMLElement>("a"))
      .map((link) => link.innerText.trim())
      .find((text) => /@/.test(text) && /\./.test(text));
    if (contactChip) {
      return contactChip.replace(/\s+/g, "");
    }

    const bodyText = document.body?.innerText ?? "";
    const match = bodyText.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return match?.[0] ?? "";
  }

  function cleanEmail(raw: string): string {
    return raw.replace(/^mailto:/i, "").split("?")[0].trim();
  }

  function findSectionByHeading(keyword: string): HTMLElement | null {
    const lowerKeyword = keyword.toLowerCase();
    const sections = document.querySelectorAll<HTMLElement>("section");
    for (const section of Array.from(sections)) {
      const heading = section.querySelector("h2, h3") as HTMLElement | null;
      if (!heading) {
        continue;
      }
      if (heading.innerText.toLowerCase().includes(lowerKeyword)) {
        return section;
      }
    }
    return null;
  }
})();
