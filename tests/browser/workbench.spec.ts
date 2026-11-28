import { test, expect, type Page } from "@playwright/test";
async function pair(page: Page, request: any) {
  const f = await (await request.get("http://127.0.0.1:38740/fixture")).json();
  await page
    .getByRole("button", { name: "Connect companion", exact: true })
    .click();
  await page.getByLabel("Companion URL").fill(f.companion);
  await page
    .getByLabel("One-time pairing code from your terminal")
    .fill(f.code);
  await page.getByRole("button", { name: "Pair companion" }).click();
  await expect(
    page.getByText("Companion connected", { exact: true }),
  ).toBeVisible();
  return f;
}
test("standalone editor loads bundled workers, edits, saves, searches, and restores a draft", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("tab", { name: /welcome.ts/ })).toBeVisible();
  await expect(page.locator(".monaco-editor")).toBeVisible();
  await pair(page, request);
  await page.getByRole("button", { name: "▸ src", exact: true }).click();
  await page.getByRole("button", { name: "◇ greet.ts", exact: true }).click();
  const input = page.locator(".monaco-editor textarea").first();
  await input.focus();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n// Edited in WrkCord");
  await page.keyboard.press("Control+s");
  await expect(
    page.getByText("Saved src/greet.ts", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Search", exact: true }).click();
  await page.getByLabel("Search project").fill("Edited in WrkCord");
  await page
    .locator(".panel-body form")
    .getByRole("button", { name: "Search", exact: true })
    .click();
  await expect(page.getByText("src/greet.ts:5", { exact: true })).toBeVisible();
  await input.focus();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("\n// recovery marker");
  await page.waitForTimeout(900);
  await page.reload();
  await expect(
    page.getByText(
      "Recovered your local editor buffers. Reconnect before saving.",
    ),
  ).toBeVisible();
  await page.getByRole("tab", { name: /greet.ts/ }).click();
  await expect(page.locator(".view-lines")).toContainText("recovery marker");
  expect(errors).toEqual([]);
});
test("private terminal and task runner execute only after project trust", async ({
  page,
  request,
}) => {
  await page.goto("/");
  await pair(page, request);
  await page.getByRole("button", { name: "terminal", exact: true }).click();
  await page.getByRole("button", { name: "Review trust", exact: true }).click();
  await page
    .getByRole("button", { name: "Trust this project", exact: true })
    .click();
  await expect(page.locator(".xterm")).toBeVisible();
  await page.locator(".xterm-helper-textarea").focus();
  await page.keyboard.type('printf "TERMINAL_BROWSER_OK\\n"');
  await page.keyboard.press("Enter");
  await expect(page.locator(".xterm-screen")).toContainText(
    "TERMINAL_BROWSER_OK",
  );
  await page.getByRole("button", { name: "▷ Run", exact: true }).click();
  await page
    .getByLabel("Arguments as a JSON array")
    .fill('["--test","test.mjs"]');
  await page.getByRole("button", { name: "Start task", exact: true }).click();
  await expect(page.locator(".run-status").first()).toHaveText("passed");
});
test("two browser clients collaborate; review and checkpoint survive reconnect", async ({
  page,
  browser,
  request,
}) => {
  const f = await (await request.get("http://127.0.0.1:38740/fixture")).json();
  await page.goto("/");
  await page.getByRole("button", { name: "Sessions", exact: true }).click();
  await page
    .getByRole("button", { name: "Create session", exact: true })
    .click();
  await page.getByLabel("Relay URL", { exact: true }).fill(f.relay);
  await page
    .getByLabel("Relay administrator credential", { exact: true })
    .fill(f.admin);
  await page
    .getByRole("button", { name: "Create session", exact: true })
    .last()
    .click();
  await expect(page.locator(".session-status")).toContainText("online");
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Access", exact: true })
    .selectOption("editor");
  await page.getByRole("button", { name: "Create invitation" }).click();
  const link = await page.getByLabel("Invitation link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  const guestContext = await browser.newContext();
  const guest = await guestContext.newPage();
  await guest.goto(link);
  await guest.getByLabel("Your display name").fill("Bob");
  await guest
    .getByRole("button", { name: "Join session", exact: true })
    .click();
  await expect(guest.locator(".session-status")).toContainText("online");
  const input = guest.locator(".monaco-editor textarea").first();
  await input.focus();
  await guest.keyboard.press("Control+End");
  await guest.keyboard.type("\n// collaborative marker");
  await expect(page.locator(".view-lines")).toContainText(
    "collaborative marker",
  );
  await guestContext.setOffline(true);
  await request.post("http://127.0.0.1:38740/disconnect-relay");
  await expect(guest.locator(".session-status")).toContainText(
    /offline|connecting/,
  );
  await input.focus();
  await guest.keyboard.press("Control+End");
  await guest.keyboard.type("\n// offline recovery marker");
  await guestContext.setOffline(false);
  await expect(page.locator(".view-lines")).toContainText(
    "offline recovery marker",
  );
  await page.getByRole("button", { name: "Checkpoint", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Name checkpoint", exact: true })
    .fill("Reviewed together");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(
    guest.getByText("Reviewed together", { exact: false }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "Revoke Bob", exact: true }).click();
  await expect(guest.locator(".session-status")).toContainText(
    "access changed",
  );
  await guestContext.close();
});
test("single-file plugin runs in an opaque iframe and cleans up through repeated enable cycles", async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("http://127.0.0.1:38740/");
  await page.evaluate(() => {
    (window as any).BdApi.Data.save("DiscordWorkbench", "recovery", {
      tabs: [
        {
          id: "legacy-draft",
          path: "legacy.ts",
          text: "// Existing saved draft",
          saved: "",
          revision: null,
          source: "scratch",
        },
      ],
    });
  });
  await page.getByRole("button", { name: "Open WrkCord", exact: true }).click();
  const frame = page.frameLocator("#discord-workbench-shell iframe");
  await expect(frame.locator(".monaco-editor")).toBeVisible();
  await expect(frame.getByRole("tab", { name: /legacy.ts/ })).toBeVisible();
  await expect(frame.locator(".brand strong")).toHaveText("WrkCord");
  expect(await page.locator("iframe").getAttribute("sandbox")).toBe(
    "allow-scripts allow-downloads allow-forms",
  );
  const f = await (await request.get("http://127.0.0.1:38740/fixture")).json();
  await frame
    .getByRole("button", { name: "Connect companion", exact: true })
    .click();
  await frame.getByLabel("Companion URL").fill(f.companion);
  await frame
    .getByLabel("One-time pairing code from your terminal")
    .fill(f.code);
  await frame.getByRole("button", { name: "Pair companion" }).click();
  await expect(
    frame.getByText("Companion connected", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/workbench-plugin.png",
    fullPage: true,
  });
  await page.evaluate(() => {
    const menu = { props: { children: [] as any[] } };
    (window as any).menuPatch(menu, {
      message: { content: '```ts\nconst wrong: number = "not a number";\n```' },
    });
    menu.props.children[0].action();
  });
  await expect(frame.getByRole("tab", { name: /message.ts/ })).toBeVisible();
  await expect(frame.locator(".problem").first()).toContainText(
    "not assignable",
  );
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => {
      (window as any).plugin.stop();
    });
    await expect(page.locator("#discord-workbench-shell")).toHaveCount(0);
    await expect(page.locator("#discord-workbench-launch")).toHaveCount(0);
    await page.evaluate(() => {
      (window as any).plugin.start();
    });
    await expect(page.locator("#discord-workbench-launch")).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});
test("artifact links open without the plugin and can be revoked by their creator", async ({
  page,
  browser,
  request,
}) => {
  const fixture = await (
    await request.get("http://127.0.0.1:38740/fixture")
  ).json();
  await page.goto("/");
  await page.getByRole("button", { name: "↗ Share", exact: true }).click();
  await page.getByLabel("Relay URL", { exact: true }).fill(fixture.relay);
  await page
    .getByLabel("Relay administrator credential, or current session host", {
      exact: true,
    })
    .fill(fixture.admin);
  await page.getByRole("button", { name: "Create link", exact: true }).click();
  const link = await page
    .getByLabel("Share link", { exact: true })
    .inputValue();
  const context = await browser.newContext();
  const reader = await context.newPage();
  await reader.goto(link);
  await expect(reader.locator(".breadcrumbs")).toContainText("artifact");
  await expect(reader.locator(".view-lines")).toContainText(
    "export function greet",
  );
  await page.getByText("Links created in this window", { exact: true }).click();
  await page.getByRole("button", { name: "Revoke link", exact: true }).click();
  await expect(page.getByText("Link revoked", { exact: true })).toBeVisible();
  await reader.goto(link);
  await expect(
    reader.getByText("Artifact unavailable", { exact: true }),
  ).toBeVisible();
  await context.close();
});
