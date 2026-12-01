import { expect, test } from "@playwright/test";

test("home shows the header and a healthy backend", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "โอตะม้าซิ่ง Board" })).toBeVisible();
  await expect(page.getByTestId("health")).toHaveText("สถานะระบบ: พร้อมใช้งาน");
});

test("unknown paths fall back to the web app", async ({ page }) => {
  await page.goto("/rooms/anything");
  await expect(page.getByRole("heading", { name: "กระดานวางแผนการแข่ง" })).toBeVisible();
});
