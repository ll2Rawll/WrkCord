const views = {
  write: {
    kicker: "A FAMILIAR KIND OF FOCUS",
    title: "A proper editor.\nIn your element.",
    description:
      "Monaco-powered editing with completion, formatting, diagnostics, and the shortcuts you already know. Real files, a real project, and room to think.",
    pills: ["TypeScript & JavaScript", "Language servers", "Draft recovery"],
    image: "editor.webp",
    alt: "WrkCord editor showing a TypeScript workspace",
  },
  run: {
    kicker: "REAL TOOLS. REAL PROGRESS.",
    title: "From a thought\nto a passing test.",
    description:
      "A private terminal, Git, and a Node debugger beside your code. Run on your trusted machine, or execute selected saved files in a restricted Docker snapshot.",
    pills: ["Private terminals", "Git & debugging", "Isolated tasks"],
    image: "terminal.webp",
    alt: "WrkCord running real Node tests in its private terminal",
  },
  together: {
    kicker: "SAME ROOM. SHARED MOMENTUM.",
    title: "Good ideas\nget better together.",
    description:
      "Invite someone into a shared session. Follow their cursor, review a change, and save the checkpoint. They can join through a browser, too.",
    pills: ["Live collaboration", "Review suggestions", "Checkpoints"],
    image: "collaboration.webp",
    alt: "Two participants editing a WrkCord session with a review comment",
  },
};
const tabs = [...document.querySelectorAll('[role="tab"]')];
function selectTab(tab) {
  for (const other of tabs) {
    const selected = other === tab;
    other.setAttribute("aria-selected", String(selected));
    other.tabIndex = selected ? 0 : -1;
  }
  const data = views[tab.dataset.view];
  document
    .getElementById("workspace-panel")
    .setAttribute("aria-labelledby", tab.id);
  document.getElementById("view-kicker").textContent = data.kicker;
  const title = document.getElementById("view-title");
  title.replaceChildren();
  data.title.split("\n").forEach((line, i) => {
    if (i) title.append(document.createElement("br"));
    title.append(document.createTextNode(line));
  });
  document.getElementById("view-description").textContent = data.description;
  const image = document.getElementById("view-image");
  image.src = `assets/${data.image}`;
  image.alt = data.alt;
  document.getElementById("view-full-image").href = image.src;
  const pills = document.getElementById("view-pills");
  pills.replaceChildren(
    ...data.pills.map((text) => {
      const span = document.createElement("span");
      span.textContent = text;
      return span;
    }),
  );
}
tabs.forEach((tab, index) => {
  tab.addEventListener("click", () => selectTab(tab));
  tab.addEventListener("keydown", (event) => {
    let next;
    if (event.key === "ArrowRight") next = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      next = (index + tabs.length - 1) % tabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    selectTab(tabs[next]);
    tabs[next].focus();
  });
});
const dialog = document.querySelector(".video-dialog"),
  video = document.getElementById("trailer");
let returnFocus;
document.querySelectorAll(".watch-film").forEach((button) =>
  button.addEventListener("click", () => {
    returnFocus = button;
    const source = matchMedia("(max-width: 720px)").matches
      ? video.dataset.vertical
      : video.dataset.wide;
    if (video.currentSrc !== new URL(source, location.href).href)
      video.src = source;
    const start = Number(button.dataset.time || 0);
    const seek = () => {
      video.currentTime = start;
    };
    if (video.readyState >= 1) seek();
    else video.addEventListener("loadedmetadata", seek, { once: true });
    dialog.showModal();
    document.body.style.overflow = "hidden";
    video.play().catch(() => {});
  }),
);
function closeFilm() {
  video.pause();
  dialog.close();
  document.body.style.overflow = "";
  returnFocus?.focus();
}
document.querySelector(".close-video").addEventListener("click", closeFilm);
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeFilm();
});
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) closeFilm();
});
document
  .querySelector(".copy-command")
  .addEventListener("click", async (event) => {
    const button = event.currentTarget;
    try {
      await navigator.clipboard.writeText(
        "npm ci\nnpm run companion -- --root /path/to/project",
      );
      button.textContent = "Copied";
      document.getElementById("announcement").textContent =
        "Companion setup commands copied.";
      setTimeout(() => (button.textContent = "Copy"), 2000);
    } catch {
      button.textContent = "Select text to copy";
    }
  });
if (
  "IntersectionObserver" in window &&
  !matchMedia("(prefers-reduced-motion: reduce)").matches
) {
  document.documentElement.classList.add("reveal-ready");
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries)
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
    },
    { threshold: 0.08 },
  );
  document
    .querySelectorAll(
      ".intro-grid,.workspace-showcase,.film-heading,.film-poster,.detail-grid article,.install-heading,.install-steps article",
    )
    .forEach((element) => {
      element.classList.add("reveal");
      observer.observe(element);
    });
}
