import { expect, test } from "@playwright/test";

test("the api answers healthy", async ({ request }) => {
  expect(await (await request.get("/api/health")).json()).toEqual({ status: "ok", postgres: "ok", redis: "ok" });
});

test("unknown paths fall back to the web app, which asks for sign-in", async ({ page }) => {
  await page.goto("/rooms/anything");
  await expect(page).toHaveURL(/\/login\?next=%2Frooms%2Fanything$/);
  await expect(page.getByRole("link", { name: "สนทนาม้าซิ่ง Board" })).toBeVisible();
});
