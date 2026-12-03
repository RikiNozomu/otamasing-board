import { expect, type Page, test } from "@playwright/test";
import { createRoom, newUser } from "./support";

async function boardReady(page: Page) {
  await expect(page.locator(".tl-canvas")).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0); // connected
}

/** Drag out a screen with the screen tool from `from` by `dx`, `dy` (not 16:9: the tool makes it so). */
async function drawScreen(page: Page, dx = 160, dy = 40) {
  const box = (await page.getByTestId("board").boundingBox())!;
  const [x, y] = [box.x + box.width / 2 - 80, box.y + box.height / 2 - 40];
  await page.getByRole("button", { name: /จอนำเสนอ \(ลากเป็น 16:9\)/ }).click();
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y + dy, { steps: 6 });
  await page.mouse.up();
}

test("the owner draws screens, puts one on air or pauses it, and the presentation link shows it: no sign-in, no UI, cursors fade", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the presentation");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Presentation");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  // Only the owner draws screens by default, with the TV tool; a drag of any shape makes a 16:9 screen, on air as the room's first.
  await expect(guest.page.getByRole("button", { name: /จอนำเสนอ \(ลากเป็น 16:9\)/ })).toHaveCount(0);
  const box = (await owner.page.getByTestId("board").boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await owner.page.mouse.click(x, y);
  await owner.page.keyboard.press("r");
  await owner.page.mouse.move(x - 60, y - 40);
  await owner.page.mouse.down();
  await owner.page.mouse.move(x + 60, y + 40, { steps: 6 });
  await owner.page.mouse.up();
  await drawScreen(owner.page);
  await expect(owner.page.getByText("จอนำเสนอ · กำลังนำเสนอ")).toBeVisible();
  await expect(guest.page.getByText("จอนำเสนอ · กำลังนำเสนอ")).toBeVisible();
  const frame = (await owner.page.locator('.tl-shape[data-shape-type="screen"]').boundingBox())!;
  expect(frame.width / frame.height).toBeCloseTo(16 / 9, 1);
  // Its size can be set on the right while it is selected.
  const panel = owner.page.getByRole("complementary", { name: "ขนาดจอ" });
  await panel.getByLabel("กว้าง (ม.)").fill("40");
  await expect(panel).toContainText("กว้าง 40 ม. × สูง 23 ม.");

  // The presentation is always on: the owner just copies its link.
  await owner.page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();
  const url = await owner.page.getByLabel("ลิงก์นำเสนอ").inputValue();
  expect(url).toMatch(/\/p\/[\w-]+$/);
  await owner.page.getByRole("button", { name: "ปิด", exact: true }).click();

  // Anyone with the link watches without signing in: the drawing, not the screen's outline, and no tools.
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(url);
  await expect(viewer.getByTestId("present").locator(".tl-shape").first()).toBeVisible();
  await expect(viewer.getByText("จอนำเสนอ")).toHaveCount(0);
  await expect(viewer.getByRole("navigation")).toHaveCount(0);
  await expect(viewer.getByTestId("backdrop")).toHaveCount(0);

  // The button beside "จอ" pauses it (the backdrop instead) and puts it back.
  await owner.page.getByRole("button", { name: /กดเพื่อปิดจอชั่วคราว/ }).click();
  await expect(viewer.getByTestId("backdrop")).toBeVisible();
  await expect(owner.page.getByText("จอนำเสนอ · ปิดจอชั่วคราว")).toBeVisible();
  await owner.page.getByRole("button", { name: /กดเพื่อนำเสนอต่อ/ }).click();
  await expect(viewer.getByTestId("backdrop")).toHaveCount(0);

  // The owner can let members draw and switch screens.
  await owner.page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();
  await owner.page.getByRole("switch", { name: /สมาชิกวาด ย้าย และเปิด\/ปิดจอนำเสนอได้/ }).click();
  await expect(guest.page.getByRole("button", { name: /^กำลังนำเสนอจอหน้า 1/ })).toBeVisible();
  await expect(guest.page.getByRole("button", { name: /จอนำเสนอ \(ลากเป็น 16:9\)/ })).toBeVisible();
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

  // A new link sends viewers of the old one out, and the old link stops working.
  await owner.page.getByRole("button", { name: "ตั้งค่าห้อง" }).click();
  await owner.page.getByRole("button", { name: "สร้างลิงก์ใหม่" }).click();
  await expect(viewer.getByRole("alert")).toContainText("เปลี่ยนลิงก์นำเสนอแล้ว");
  await expect(owner.page.getByLabel("ลิงก์นำเสนอ")).not.toHaveValue(url);
  await viewer.reload();
  await expect(viewer.getByRole("alert")).toContainText("ลิงก์นำเสนอนี้ใช้ไม่ได้");
});

test("each page has its own screen, and a page number beside the screen menu puts it on air or pauses it", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the screen menu");
  const owner = await newUser(browser);
  await createRoom(owner.page, "Two pages");
  await boardReady(owner.page);
  await drawScreen(owner.page);
  await owner.page.keyboard.press("Escape");
  await expect(owner.page.getByText("จอนำเสนอ · กำลังนำเสนอ")).toBeVisible();
  const first = await owner.page.locator(".tlui-page-menu__trigger").innerText();

  await owner.page.locator(".tlui-page-menu__trigger").click();
  await owner.page.getByTestId("page-menu.create").click();
  await owner.page.keyboard.press("Escape");
  await expect(owner.page.locator('.tl-shape[data-shape-type="screen"]')).toHaveCount(0);
  await expect(owner.page.getByRole("button", { name: /^หน้า 2 ยังไม่มีจอ/ })).toBeDisabled();

  // This page's own screen; it is not on air until picked.
  await owner.page.getByRole("button", { name: /จอนำเสนอ \(ลากเป็น 16:9\)/ }).click();
  const box = (await owner.page.getByTestId("board").boundingBox())!;
  await owner.page.mouse.move(box.x + 300, box.y + 200);
  await owner.page.mouse.down();
  await owner.page.mouse.move(box.x + 500, box.y + 300, { steps: 6 });
  await owner.page.mouse.up();
  await owner.page.keyboard.press("Escape");
  await expect(owner.page.locator('.tl-shape[data-shape-type="screen"]').getByText("จอนำเสนอ", { exact: true })).toBeVisible();
  await owner.page.getByRole("button", { name: /^นำเสนอจอหน้า 2/ }).click();
  await expect(owner.page.getByText("จอนำเสนอ · กำลังนำเสนอ")).toBeVisible();
  await expect(owner.page.getByRole("button", { name: /^นำเสนอจอหน้า 1/ })).toBeVisible();

  // The server kept it: after a reload the first page's screen is off the air.
  await owner.page.reload();
  await boardReady(owner.page);
  await owner.page.locator(".tlui-page-menu__trigger").click();
  await owner.page.locator(".tlui-page-menu__item").filter({ hasText: first.trim() }).first().click();
  await expect(owner.page.locator('.tl-shape[data-shape-type="screen"]').getByText("จอนำเสนอ", { exact: true })).toBeVisible();
  await expect(owner.page.getByRole("button", { name: /^นำเสนอจอหน้า 1/ })).toBeVisible();
  // Any page's screen goes on air from its number, without leaving this page.
  await owner.page.getByRole("button", { name: /^กำลังนำเสนอจอหน้า 2/ }).click();
  await expect(owner.page.getByRole("button", { name: /^จอหน้า 2 ปิดชั่วคราวอยู่/ })).toBeVisible();
  await owner.page.getByRole("button", { name: /^นำเสนอจอหน้า 1/ }).click();
  await expect(owner.page.getByText("จอนำเสนอ · กำลังนำเสนอ")).toBeVisible();
  await expect(owner.page.getByRole("button", { name: /^นำเสนอจอหน้า 2/ })).toBeVisible();
});
