import { expect, type Page } from "@playwright/test";

let n = 0;
/** A username no other test (or earlier run on the same database) uses. */
export const uniqueName = () => `u${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** Sign up through the form and land on the home page. */
export async function signUp(page: Page, username = uniqueName(), password = "password1") {
  await page.goto("/register");
  await page.getByLabel("ชื่อผู้ใช้").fill(username);
  await page.getByLabel("ชื่อที่แสดง").fill(`คุณ ${username}`);
  await page.getByLabel("รหัสผ่าน").fill(password);
  await page.getByRole("button", { name: "สมัครและเข้าใช้งาน" }).click();
  await expect(page.getByRole("heading", { name: "ห้องของฉัน" })).toBeVisible();
  return { username, password };
}
