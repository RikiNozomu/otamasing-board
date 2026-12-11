import { expect, test } from "@playwright/test";
import { signUp, uniqueName } from "./support";

test("the home page always asks for sign-in first", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("heading", { name: "เข้าสู่ระบบ" })).toBeVisible();
});

test("sign up, sign out, and sign back in to where you were going", async ({ page }) => {
  const { username, password } = await signUp(page);
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/login\?next=%2Fsettings$/);
  await page.getByLabel("ชื่อผู้ใช้").fill(username.toUpperCase());
  await page.getByLabel("รหัสผ่าน").fill("wrong-password");
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(page.getByRole("alert")).toHaveText("ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง");
  await page.getByLabel("รหัสผ่าน").fill(password);
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(page.getByRole("heading", { name: "ตั้งค่าโปรไฟล์" })).toBeVisible();
});

test("a taken username is refused", async ({ page }) => {
  const { username } = await signUp(page);
  await page.getByRole("button", { name: "ออกจากระบบ" }).click();
  await expect(page).toHaveURL(/\/login$/); // sign-out finishes with a full page load
  await page.goto("/register");
  await page.getByLabel("ชื่อผู้ใช้").fill(username);
  await page.getByLabel("ชื่อที่แสดง").fill("x");
  await page.getByLabel("รหัสผ่าน").fill("password1");
  await page.getByRole("button", { name: "สมัครและเข้าใช้งาน" }).click();
  await expect(page.getByRole("alert")).toHaveText("ชื่อผู้ใช้นี้มีคนใช้แล้ว");
});

test("change the display name and the profile picture", async ({ page }) => {
  await signUp(page, uniqueName());
  await page.getByRole("link", { name: "ตั้งค่าโปรไฟล์" }).click();

  await page.getByLabel("ชื่อที่แสดง").fill("โค้ชสนทนา");
  await page.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByRole("status")).toHaveText("บันทึกแล้ว");
  await expect(page.locator("header")).toContainText("โค้ชสนทนา");

  // A 40×20 PNG: the page crops it square and uploads WebP.
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAIAAABwJOjsAAAAJ0lEQVR4nGPkYs1mGAjANCC2jlo8avGoxaMWj1o8avGoxaMWDwgAAEbCAKJHcAmpAAAAAElFTkSuQmCC", "base64");
  await page.locator('input[type="file"]').setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("button", { name: "ลบรูป" })).toBeVisible();
  const src = await page.locator("main img").getAttribute("src");
  expect(src).toMatch(/^\/api\/users\/.+\/avatar\?v=\d+$/);
  expect((await page.request.get(src!)).headers()["content-type"]).toBe("image/webp");
});
