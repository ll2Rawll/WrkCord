/**
 * @name WrkCord
 * @author WrkCord contributors
 * @description Local-first code editing, project tools, and collaborative sessions inside Discord. Requires a separately started companion for local development tools.
 * @version 0.1.1
 */
module.exports = class WrkCord {
  start() {
    this.stop();
    this.name = "WrkCord";
    // Keep the existing recovery namespace so renaming the plugin does not lose drafts.
    this.storageKey = "DiscordWorkbench";
    this.cleanups = [];
    this.api = BdApi;
    const style = document.createElement("style");
    style.textContent =
      "#discord-workbench-launch{position:fixed;right:24px;bottom:82px;z-index:9000;background:#ad9af4;color:#211a37;border:1px solid #d5c5ff55;border-radius:12px;padding:12px 16px;font:600 12px system-ui;box-shadow:0 6px 25px #0005;cursor:pointer}#discord-workbench-shell{position:fixed;inset:38px 12px 12px 74px;z-index:9500;border:1px solid #454057;border-radius:12px;overflow:hidden;box-shadow:0 20px 100px #0008;background:#151922}#discord-workbench-shell[hidden]{display:none}#discord-workbench-shell iframe{border:0;width:100%;height:100%;display:block}";
    document.head.append(style);
    this.cleanups.push(() => style.remove());
    const button = document.createElement("button");
    button.id = "discord-workbench-launch";
    button.textContent = "〈 〉 WrkCord";
    button.title = "Open WrkCord";
    button.setAttribute("aria-label", "Open WrkCord");
    document.body.append(button);
    this.cleanups.push(() => button.remove());
    this.shell = document.createElement("section");
    this.shell.id = "discord-workbench-shell";
    this.shell.setAttribute("aria-label", "WrkCord");
    this.shell.hidden = true;
    document.body.append(this.shell);
    this.cleanups.push(() => this.shell?.remove());
    const ensureFrame = () => {
      if (this.frame) return;
      this.frame = document.createElement("iframe");
      this.frame.title = "WrkCord editor";
      // An opaque origin prevents the editor and previews from accessing Discord's DOM.
      this.frame.setAttribute(
        "sandbox",
        "allow-scripts allow-downloads allow-forms",
      );
      this.frame.addEventListener("load", () => {
        if (this.frame) this.frame.dataset.ready = "yes";
      });
      this.frame.srcdoc = WORKBENCH_HTML;
      this.shell.append(this.frame);
    };
    this.open = () => {
      ensureFrame();
      this.shell.hidden = false;
      button.hidden = true;
    };
    button.onclick = this.open;
    const listener = async (event) => {
      if (
        !this.frame ||
        event.source !== this.frame.contentWindow ||
        !event.data?.workbench
      )
        return;
      const message = event.data;
      if (message.type === "minimize") {
        this.shell.hidden = true;
        button.hidden = false;
      }
      if (message.type === "recover") {
        const value = BdApi.Data.load(this.storageKey, "recovery") || null;
        this.frame.contentWindow.postMessage(
          { workbench: true, type: "recovery", value },
          "*",
        );
      }
      if (message.type === "persist") {
        const serialized = JSON.stringify(message.value);
        if (serialized.length <= 4 * 1024 * 1024)
          BdApi.Data.save(this.storageKey, "recovery", message.value);
      }
      if (
        message.type === "clipboard" &&
        typeof message.text === "string" &&
        message.text.length <= 2 * 1024 * 1024
      ) {
        try {
          await navigator.clipboard.writeText(message.text);
          BdApi.UI.showToast(
            "Copied. Review the destination and paste into Discord.",
            { type: "success" },
          );
        } catch {
          BdApi.UI.showToast(
            "Clipboard access failed. Copy from the editor manually.",
            { type: "error" },
          );
        }
      }
    };
    window.addEventListener("message", listener);
    this.cleanups.push(() => window.removeEventListener("message", listener));
    const keydown = (event) => {
      if (event.ctrlKey && event.shiftKey && event.code === "KeyW") {
        event.preventDefault();
        if (this.shell.hidden) this.open();
        else {
          this.shell.hidden = true;
          button.hidden = false;
        }
      }
    };
    window.addEventListener("keydown", keydown);
    this.cleanups.push(() => window.removeEventListener("keydown", keydown));
    if (BdApi.ContextMenu?.patch && BdApi.ContextMenu?.buildItem) {
      try {
        const unpatch = BdApi.ContextMenu.patch("message", (menu, props) => {
          const content = props?.message?.content;
          if (typeof content !== "string") return;
          const match = content.match(/```([^\n]*)\n([\s\S]*?)```/);
          if (!match) return;
          const item = BdApi.ContextMenu.buildItem({
            id: "workbench-open-code",
            label: "Open code in WrkCord",
            action: () => {
              this.open();
              const extension =
                {
                  javascript: "js",
                  typescript: "ts",
                  python: "py",
                  rust: "rs",
                }[match[1].trim()] ||
                match[1]
                  .trim()
                  .replace(/[^a-z0-9]/gi, "")
                  .slice(0, 12) ||
                "txt";
              const send = () =>
                this.frame?.contentWindow?.postMessage(
                  {
                    workbench: true,
                    type: "import",
                    path: `message.${extension}`,
                    text: match[2],
                  },
                  "*",
                );
              if (this.frame.dataset.ready) send();
              else {
                this.frame.addEventListener(
                  "load",
                  () => {
                    this.frame.dataset.ready = "yes";
                    send();
                  },
                  { once: true },
                );
              }
            },
          });
          if (Array.isArray(menu?.props?.children))
            menu.props.children.push(item);
        });
        this.cleanups.push(unpatch);
      } catch {
        /* Optional integration: standalone launcher remains available. */
      }
    }
  }
  stop() {
    for (const dispose of this.cleanups || []) {
      try {
        dispose?.();
      } catch {}
    }
    this.cleanups = [];
    this.frame = null;
    this.shell = null;
  }
  getSettingsPanel() {
    const element = document.createElement("div");
    element.style.padding = "20px";
    element.textContent =
      "Use the WrkCord button or Ctrl+Shift+W. Start the companion separately, authorize a project directory, then enter its one-time pairing code. This alpha bundles Monaco locally; it does not run VS Code extensions. Recovery buffers are stored locally in BetterDiscord plugin data. The companion owns terminals and tasks; the plugin does not spawn processes.";
    return element;
  }
};
