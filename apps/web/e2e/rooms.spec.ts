import { expect, test } from "@playwright/test";
import { createRoom, newUser, signUp } from "./support";

test("a new user starts on an empty room list, and comes back to their latest room", async ({ page }) => {
  await signUp(page);
  await expect(page).toHaveURL(/\/rooms$/);
  await expect(page.getByText("ยังไม่มีห้อง")).toBeVisible();

  const first = await createRoom(page, "Room A");
  await createRoom(page, "Room B");
  // The browser remembers the room it was last in, even if another room is newer.
  await page.goto(`/rooms/${first}`);
  await expect(page.getByRole("heading", { level: 1, name: "Room A" })).toBeVisible();
  await page.goto("/");
  await expect(page).toHaveURL(new RegExp(`/rooms/${first}$`));
  // Wait for the room to load: it remembers itself, which would undo the clear below.
  await expect(page.getByRole("heading", { level: 1, name: "Room A" })).toBeVisible();

  // Without that memory the latest room wins.
  await page.evaluate(() => localStorage.clear());
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "Room B" })).toBeVisible();
});

test("the owner invites by username and by link, sets view-only, and bans", async ({ browser }) => {
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const linkGuest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Mile CS");

  await owner.page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();
  const panel = owner.page.getByRole("complementary", { name: "ตั้งค่าห้อง" });
  await panel.getByLabel("ชื่อผู้ใช้ที่จะเชิญ").fill(guest.username);
  await panel.getByRole("button", { name: "เชิญ", exact: true }).click();
  await expect(panel.getByText(`@${guest.username}`)).toBeVisible();

  await panel.getByRole("button", { name: "สร้างลิงก์เชิญ" }).click();
  const link = await panel.getByLabel("ลิงก์เชิญ").inputValue();
  await linkGuest.page.goto(link);
  await expect(linkGuest.page.getByRole("heading", { level: 1, name: "Mile CS" })).toBeVisible();

  await panel.getByRole("switch", { name: /สมาชิกแก้กระดานได้/ }).click();
  await expect(panel.getByRole("switch", { name: /สมาชิกแก้กระดานได้/ })).toHaveAttribute("aria-checked", "false");
  await guest.page.goto(`/rooms/${roomId}`);
  await expect(guest.page.getByText("ดูอย่างเดียว")).toBeVisible();
  await expect(guest.page.getByRole("button", { name: "ตั้งค่าห้อง" })).toHaveCount(0);

  // The owner picks the guest's cursor colour; the guest's own picker follows live.
  const guestRow = panel.getByRole("listitem").filter({ hasText: `@${guest.username}` });
  await guestRow.locator("summary").click();
  await guestRow.getByRole("radio", { name: "เขียว", exact: true }).click();
  await guest.page.getByLabel("สีเคอร์เซอร์และเลเซอร์ของฉัน").first().click();
  await expect(guest.page.getByRole("radio", { name: "เขียว", exact: true })).toHaveAttribute("aria-checked", "true");
  // Any RGB colour too, and the owner's panel follows.
  await guest.page.getByLabel("สีเคอร์เซอร์และเลเซอร์ของฉัน: เลือกสีเอง").fill("#123abc");
  await expect(guestRow.locator("summary span").first()).toHaveCSS("background-color", "rgb(18, 58, 188)");

  await panel.getByRole("listitem").filter({ hasText: `@${guest.username}` }).getByRole("button", { name: "แบน" }).click();
  await expect(panel.getByRole("heading", { name: "ถูกแบน (1)" })).toBeVisible();
  await guest.page.reload();
  await expect(guest.page.getByRole("alert")).toContainText("ไม่พบห้องนี้");
});

test("the owner deletes a room", async ({ page }) => {
  await signUp(page);
  await createRoom(page, "To delete");
  await page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();
  await page.getByRole("button", { name: "ลบห้องนี้…" }).click();
  await page.getByRole("button", { name: "ยืนยันลบ" }).click();
  await expect(page).toHaveURL(/\/rooms$/);
  await expect(page.getByText("To delete")).toHaveCount(0);
});
