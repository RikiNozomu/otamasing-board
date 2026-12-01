import { expect, type Page, test } from "@playwright/test";
import { createRoom, newUser, signUp } from "./support";

async function signInAsAdmin(page: Page) {
  await page.goto("/login");
  await page.getByLabel("ชื่อผู้ใช้").fill("admin");
  await page.getByLabel("รหัสผ่าน").fill("e2e-admin-pass"); // playwright.config.ts
  await page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await page.getByRole("link", { name: "ผู้ดูแล" }).click();
  await expect(page.getByRole("heading", { name: "ผู้ดูแลระบบ" })).toBeVisible();
}

test("only admins get the admin page", async ({ page }) => {
  await signUp(page);
  await expect(page.getByRole("link", { name: "ผู้ดูแล" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page.getByRole("alert")).toHaveText("สำหรับผู้ดูแลระบบเท่านั้น");
});

test("the admin resets a password, suspends a user, deletes a room and sees it all in the log", async ({ page, browser }) => {
  const coach = await newUser(browser);
  const roomName = `Admin ${coach.username}`;
  await createRoom(coach.page, roomName);
  // Off the board, so its socket can't send the page to /login while the test does.
  await coach.page.goto("/settings");
  await signInAsAdmin(page);

  const row = page.getByRole("listitem", { name: coach.username, exact: true });
  await row.getByRole("button", { name: "รีเซ็ตรหัสผ่าน" }).click();
  await row.getByLabel("รหัสผ่านใหม่").fill("brand-new-pass");
  await row.getByRole("button", { name: "บันทึก" }).click();
  await expect(page.getByRole("status")).toHaveText(`ตั้งรหัสผ่านใหม่ให้ @${coach.username} แล้ว`);

  // The coach's sessions ended; the new password works.
  await coach.page.goto("/login");
  await coach.page.getByLabel("ชื่อผู้ใช้").fill(coach.username);
  await coach.page.getByLabel("รหัสผ่าน").fill("brand-new-pass");
  await coach.page.getByRole("button", { name: "เข้าสู่ระบบ" }).click();
  await expect(coach.page.getByRole("heading", { level: 1, name: roomName })).toBeVisible();
  await expect(coach.page.locator(".tl-canvas")).toBeVisible();
  await expect(coach.page.getByRole("status")).toHaveCount(0); // the board is connected

  // Suspending sends them out of the board straight away.
  await row.getByRole("button", { name: "ระงับบัญชี" }).click();
  await expect(row.getByText("ระงับอยู่")).toBeVisible();
  await expect(coach.page.getByRole("alert")).toHaveText("บัญชีนี้ถูกระงับ");
  await row.getByRole("button", { name: "ยกเลิกการระงับ" }).click();
  await expect(row.getByText("ระงับอยู่")).toHaveCount(0);

  await page.getByRole("tab", { name: "ห้อง" }).click();
  const room = page.getByRole("listitem", { name: roomName, exact: true });
  await expect(room).toContainText(`คุณ ${coach.username}`);
  await room.getByRole("button", { name: "ลบห้อง…" }).click();
  await room.getByRole("button", { name: "ยืนยันลบ" }).click();
  await expect(room).toHaveCount(0);

  await page.getByRole("tab", { name: "ระบบ" }).click();
  await expect(page.getByRole("tabpanel")).toContainText("เชื่อมต่อได้");

  await page.getByRole("tab", { name: "บันทึกการกระทำ" }).click();
  const log = page.getByRole("tabpanel");
  // Newest first; other tests write to the same log, so match each entry by its target.
  await expect(log.getByRole("listitem").filter({ hasText: `"${roomName}"` }).first()).toContainText("@adminลบห้อง");
  const coachEntries = log.getByRole("listitem").filter({ hasText: new RegExp(`@${coach.username}$`) });
  await expect(coachEntries.nth(0)).toContainText("ยกเลิกการระงับ");
  await expect(coachEntries.nth(1)).toContainText("ระงับบัญชี");
  await expect(coachEntries.nth(2)).toContainText("รีเซ็ตรหัสผ่าน");
});
