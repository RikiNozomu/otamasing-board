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
  await expect(guest.page.getByRole("navigation", { name: "เครื่องมือ" }).getByRole("button")).toHaveCount(3); // select, hand, laser
  await drawRectangle(guest.page);
  await drawRectangle(owner.page);
  await expect(guest.page.locator(".tl-shape")).toHaveCount(1);
  await expect(owner.page.locator(".tl-shape")).toHaveCount(1);

  const guestId = (await (await guest.page.request.get("/api/me")).json()).id;
  await owner.page.request.post(`/api/rooms/${roomId}/bans/${guestId}`);
  await expect(guest.page.getByRole("alert")).toContainText("คุณถูกแบนจากห้องนี้");
});

test("the style panel colours, locks and orders shapes, and others see the colours", async ({ browser, isMobile }) => {
  test.skip(isMobile, "drawing with a mouse; the desktop run covers the style panel");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Colours");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  await drawRectangle(owner.page); // a new shape stays selected
  const panel = owner.page.getByRole("complementary", { name: "สีและรูปแบบ" });
  await panel.getByRole("button", { name: "สีเส้น #2F6FE0" }).click();
  await panel.getByRole("button", { name: "สีพื้น #FFED0D" }).click();
  await expect(panel.getByRole("button", { name: "สีพื้น #FFED0D" })).toHaveAttribute("aria-pressed", "true");
  for (const page of [owner.page, guest.page]) {
    await expect(page.locator('.tl-shape [stroke="#2F6FE0"]').first()).toBeAttached();
    await expect(page.locator('.tl-shape [fill="#FFED0D"]').first()).toBeAttached();
  }

  await panel.getByRole("button", { name: "ไว้หลังสุด" }).click();
  await panel.getByRole("button", { name: "ทำสำเนา" }).click();
  await expect(guest.page.locator(".tl-shape")).toHaveCount(2);

  await panel.getByRole("button", { name: "ล็อก", exact: true }).click(); // locks the copy and lets go of it
  const unlock = panel.getByRole("button", { name: "ปลดล็อกทั้งหมด (1)" });
  await unlock.click();
  await expect(unlock).toHaveCount(0);
});

test("a course goes on the page from a race preset, and turning the board turns it for everyone", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the course bar");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Course");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  await owner.page.getByRole("button", { name: "เลือกสนาม" }).click();
  const picker = owner.page.getByRole("form", { name: "เลือกสนาม" });
  await picker.getByLabel("เรซ G1 / JpnI (ไม่บังคับ)").selectOption("Japan Cup");
  await expect(picker.getByLabel("ระยะ (เมตร)")).toHaveValue("2400");
  await picker.getByRole("button", { name: "วางสนาม" }).click();
  for (const page of [owner.page, guest.page]) {
    await expect(page.locator(".tl-shape").getByText("ปล่อยตัว 2400")).toBeAttached();
    await expect(page.getByRole("button", { name: "Tokyo · หญ้า 2400 ม." })).toBeVisible();
  }
  await expect(owner.page.getByRole("button", { name: /ปลดล็อกทั้งหมด/ })).toHaveCount(0); // the course is not "locked by someone"

  await owner.page.getByRole("button", { name: "หมุนกระดานตามเข็ม 15°" }).click();
  await owner.page.getByRole("button", { name: "หมุนกระดานตามเข็ม 15°" }).click();
  await guest.page.getByRole("button", { name: "ตั้งตรง (30°)" }).click();
  await expect(owner.page.getByRole("button", { name: /ตั้งตรง/ })).toHaveCount(0);

  // Shift + Space, then drag: turn freely round the middle of the course.
  const box = (await owner.page.getByTestId("board").boundingBox())!;
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2];
  await owner.page.mouse.move(cx + 200, cy);
  await owner.page.keyboard.down("Shift");
  await owner.page.keyboard.down("Space");
  await owner.page.mouse.down();
  await owner.page.mouse.move(cx, cy + 200, { steps: 6 });
  await owner.page.mouse.up();
  await owner.page.keyboard.up("Space");
  await owner.page.keyboard.up("Shift");
  await expect(guest.page.getByRole("button", { name: /ตั้งตรง \((8\d|9\d)°\)/ })).toBeVisible();
  await expect(owner.page.locator(".tl-shape")).toHaveCount(1); // the drag drew nothing
  await owner.page.keyboard.press("ControlOrMeta+z"); // one drag, one undo
  await expect(guest.page.getByRole("button", { name: /ตั้งตรง/ })).toHaveCount(0);

  await owner.page.getByRole("button", { name: "Tokyo · หญ้า 2400 ม." }).click();
  await picker.getByLabel("สนาม").selectOption("nakayama");
  await picker.getByLabel("ระยะ (เมตร)").fill("2500");
  await picker.getByRole("button", { name: "เปลี่ยนสนาม" }).click();
  await expect(guest.page.getByRole("button", { name: "Nakayama · หญ้า 2500 ม." })).toBeVisible();
});
