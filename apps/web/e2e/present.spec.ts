import { expect, type Page, test } from "@playwright/test";
import { createRoom, newUser } from "./support";

async function boardReady(page: Page) {
  await expect(page.locator(".tl-canvas")).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0); // connected
}

test("the owner frames the board and shares a presentation link: no sign-in, no UI, cursors fade", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the presentation");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Presentation");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  // Only the owner places the frame by default. It goes down locked.
  await expect(guest.page.getByRole("button", { name: "จอ", exact: true })).toHaveCount(0);
  const box = (await owner.page.getByTestId("board").boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await owner.page.mouse.click(x, y);
  await owner.page.keyboard.press("r");
  await owner.page.mouse.move(x - 60, y - 40);
  await owner.page.mouse.down();
  await owner.page.mouse.move(x + 60, y + 40, { steps: 6 });
  await owner.page.mouse.up();
  await owner.page.getByRole("button", { name: "จอ", exact: true }).click();
  await owner.page.getByRole("menuitem", { name: /วางกรอบจอ/ }).click();
  await expect(owner.page.getByText("จอนำเสนอ · ล็อก")).toBeVisible();
  await expect(guest.page.getByText("จอนำเสนอ · ล็อก")).toBeVisible();

  await owner.page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();
  await owner.page.getByRole("switch", { name: /เปิดลิงก์นำเสนอ/ }).click();
  const url = await owner.page.getByLabel("ลิงก์นำเสนอ").inputValue();
  expect(url).toMatch(/\/p\/[\w-]+$/);

  // Anyone with the link watches without signing in: the drawing, not the frame, and no tools.
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(url);
  await expect(viewer.getByTestId("present").locator(".tl-shape").first()).toBeVisible();
  await expect(viewer.getByText("จอนำเสนอ")).toHaveCount(0);
  await expect(viewer.getByRole("navigation")).toHaveCount(0);

  // The owner can let members move the frame.
  await owner.page.getByRole("switch", { name: /สมาชิกย้ายและปรับขนาดกรอบ/ }).click();
  await expect(guest.page.getByRole("button", { name: "จอ", exact: true })).toBeVisible();
  await guest.page.close();

  // The coach's cursor shows even with nobody else in the room, then fades once it stops (3 s by default).
  await owner.page.getByRole("button", { name: "ปิด", exact: true }).click();
  await owner.page.mouse.move(x + 20, y + 10);
  await owner.page.mouse.move(x + 50, y + 30, { steps: 5 });
  await expect(viewer.locator(".tl-collaborator__cursor")).toHaveCount(1);
  // In the coach's own cursor and laser colour, which follows a change live.
  const me = (await (await owner.page.request.get("/api/me")).json()) as { id: string };
  await owner.page.request.put(`/api/rooms/${roomId}/members/${me.id}/color`, { data: { color: "#11B3A3" } });
  await owner.page.mouse.move(x + 40, y + 20, { steps: 3 });
  await expect(viewer.locator(".tl-collaborator__cursor use")).toHaveAttribute("color", "#11B3A3");
  await expect(viewer.locator(".tl-collaborator__cursor")).toHaveCount(0, { timeout: 8000 });
  await owner.page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();

  // Turning the link off sends viewers out, and the old link stops working.
  await owner.page.getByRole("switch", { name: /เปิดลิงก์นำเสนอ/ }).click();
  await expect(viewer.getByRole("alert")).toContainText("ปิดการนำเสนอ");
  await viewer.reload();
  await expect(viewer.getByRole("alert")).toContainText("ลิงก์นำเสนอนี้ใช้ไม่ได้");
});

test("the frame can be brought to the page being worked on", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the frame menu");
  const owner = await newUser(browser);
  await createRoom(owner.page, "Two pages");
  await boardReady(owner.page);
  const menu = () => owner.page.getByRole("button", { name: "จอ", exact: true }).click();
  await menu();
  await owner.page.getByRole("menuitem", { name: /วางกรอบจอ/ }).click();

  await owner.page.locator(".tlui-page-menu__trigger").click();
  await owner.page.getByTestId("page-menu.create").click();
  await owner.page.keyboard.press("Escape");
  await expect(owner.page.getByText("จอนำเสนอ · ล็อก")).toHaveCount(0);
  const here = await owner.page.locator(".tlui-page-menu__trigger").innerText();

  await menu();
  await expect(owner.page.getByRole("menuitem", { name: /^ไปที่กรอบจอ \(/ })).toBeVisible();
  await owner.page.getByRole("menuitem", { name: "ย้ายกรอบจอมาหน้านี้" }).click();
  await expect(owner.page.getByText("จอนำเสนอ · ล็อก")).toBeVisible(); // still locked, now here
  await menu();
  await expect(owner.page.getByRole("menuitem", { name: "ย้ายกรอบจอมาหน้านี้" })).toHaveCount(0);

  // The server kept the move: after a reload the frame is on the new page.
  await owner.page.reload();
  await boardReady(owner.page);
  await owner.page.locator(".tlui-page-menu__trigger").click();
  await owner.page.locator(".tlui-page-menu__item").filter({ hasText: here.trim() }).first().click();
  await expect(owner.page.getByText("จอนำเสนอ · ล็อก")).toBeVisible();
});
