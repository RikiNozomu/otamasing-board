import { expect, type Page, test } from "@playwright/test";
import { createRoom, newUser } from "./support";

async function boardReady(page: Page) {
  await expect(page.locator(".tl-canvas")).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0); // connected
}

/** Draw a rectangle in the middle of the board. */
async function drawRectangle(page: Page) {
  const box = (await page.getByTestId("board").boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x, y);
  await page.keyboard.press("r");
  await page.mouse.move(x - 80, y - 50);
  await page.mouse.down();
  await page.mouse.move(x + 80, y + 50, { steps: 8 });
  await page.mouse.up();
}

test("people in a room see each other's drawing and cursor live, and the board stays after a reload", async ({ browser, isMobile }) => {
  test.skip(isMobile, "drawing with a mouse; the desktop run covers the live board");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Live board");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  await drawRectangle(owner.page);
  await expect(owner.page.locator(".tl-shape")).toHaveCount(1);
  await expect(guest.page.locator(".tl-shape")).toHaveCount(1);

  const box = (await guest.page.getByTestId("board").boundingBox())!;
  await guest.page.mouse.move(box.x + 100, box.y + 120);
  await guest.page.mouse.move(box.x + 140, box.y + 160, { steps: 5 });
  await expect(owner.page.locator(".tl-collaborator__cursor")).toHaveCount(1);

  await guest.page.reload();
  await boardReady(guest.page);
  await expect(guest.page.locator(".tl-shape")).toHaveCount(1);
});

test("a view-only member can watch but not draw, and a banned member is sent out", async ({ browser, isMobile }) => {
  test.skip(isMobile, "drawing with a mouse; the desktop run covers the live board");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "View only");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(guest.page);
  await boardReady(owner.page);

  await owner.page.request.patch(`/api/rooms/${roomId}`, { data: { membersCanEdit: false } });
  await expect(guest.page.getByText("ดูอย่างเดียว")).toBeVisible();
  await drawRectangle(guest.page);
  await drawRectangle(owner.page);
  await expect(guest.page.locator(".tl-shape")).toHaveCount(1);
  await expect(owner.page.locator(".tl-shape")).toHaveCount(1);

  const guestId = (await (await guest.page.request.get("/api/me")).json()).id;
  await owner.page.request.post(`/api/rooms/${roomId}/bans/${guestId}`);
  await expect(guest.page.getByRole("alert")).toContainText("คุณถูกแบนจากห้องนี้");
});
