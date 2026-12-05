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

  // The guest picks their own cursor colour; the owner sees it.
  await guest.page.getByLabel("สีเคอร์เซอร์และเลเซอร์ของฉัน").first().click();
  await guest.page.getByRole("radio", { name: "ชมพู" }).click();
  await guest.page.mouse.move(box.x + 180, box.y + 200, { steps: 5 });
  await expect(owner.page.locator(".tl-collaborator__cursor use")).toHaveAttribute("color", "#E34BA9");

  await guest.page.reload();
  await boardReady(guest.page);
  await expect(guest.page.locator(".tl-shape")).toHaveCount(1);
});

test("a big picture dropped on the board is shrunk, stored as a file, and reaches everyone and stays after a reload", async ({ browser, isMobile }) => {
  test.skip(isMobile, "dropping a file; the desktop run covers it");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Pictures");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  // A 1800×1200 noise PNG is about 6 MB: over the 5 MB limit for a socket message or a stored picture as it is.
  await owner.page.evaluate(async () => {
    const canvas = Object.assign(document.createElement("canvas"), { width: 1800, height: 1200 });
    const ctx = canvas.getContext("2d")!;
    const pixels = ctx.createImageData(canvas.width, canvas.height);
    crypto.getRandomValues(pixels.data.subarray(0, 65536));
    for (let i = 65536; i < pixels.data.length; i += 65536) pixels.data.copyWithin(i, 0, 65536);
    for (let i = 0; i < pixels.data.length; i += 997) pixels.data[i] = (i * 31) & 255;
    for (let i = 3; i < pixels.data.length; i += 4) pixels.data[i] = 255;
    ctx.putImageData(pixels, 0, 0);
    const png = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([png], "big.png", { type: "image/png" }));
    const el = document.querySelector(".tl-canvas")!;
    for (const type of ["dragenter", "dragover", "drop"]) el.dispatchEvent(new DragEvent(type, { dataTransfer: dt, clientX: 600, clientY: 400, bubbles: true, cancelable: true }));
  });
  const picture = (page: Page) => page.locator('.tl-shape[data-shape-type="image"] img');
  const stored = new RegExp(`^/api/assets/rooms/${roomId}/[\\w-]+\\.webp$`);
  await expect(picture(guest.page)).toHaveAttribute("src", stored);
  await owner.page.reload();
  await boardReady(owner.page);
  await expect(picture(owner.page)).toHaveAttribute("src", stored);
  // The file itself: shrunk to 2048 px at most, as WebP.
  const res = await owner.page.request.get((await picture(owner.page).getAttribute("src"))!);
  expect(res.headers()["content-type"]).toBe("image/webp");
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
  await expect(panel.getByRole("button", { name: "สีเส้น #2F6FE0" })).toHaveCSS("outline-style", "solid"); // the picked one is framed
  await expect(panel.getByRole("button", { name: "สีเส้น #000000" })).toHaveCSS("outline-style", "none");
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
  await expect(picker.getByLabel("ระยะ")).toHaveValue("turf:2400");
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
  // Only the races the venue runs are offered, with the loop where it has two.
  await expect(picker.getByLabel("ระยะ").locator("option", { hasText: "หญ้า 2400 ม." })).toHaveCount(0);
  await picker.getByLabel("ระยะ").selectOption({ label: "หญ้า 2500 ม. วงใน" });
  await picker.getByRole("button", { name: "เปลี่ยนสนาม" }).click();
  await expect(guest.page.getByRole("button", { name: "Nakayama · หญ้า 2500 ม. วงใน" })).toBeVisible();

  await owner.page.getByRole("button", { name: "Nakayama · หญ้า 2500 ม. วงใน" }).click();
  await picker.getByLabel("ระยะ").selectOption({ label: "หญ้า 2600 ม. วงนอก" });
  await picker.getByRole("button", { name: "เปลี่ยนสนาม" }).click();
  await expect(guest.page.getByRole("button", { name: "Nakayama · หญ้า 2600 ม. วงนอก" })).toBeVisible();

  // Hiding the unused loops leaves just the outer turf loop (2600 starts on it, no chute).
  const bands = guest.page.locator('.tl-shape[data-shape-type="course"] g[opacity] > path');
  await expect.poll(() => bands.count()).toBeGreaterThan(2);
  await owner.page.getByRole("button", { name: "Nakayama · หญ้า 2600 ม. วงนอก" }).click();
  await picker.getByLabel("ซ่อนลู่และชูตที่เรซนี้ไม่ได้ใช้").check();
  await picker.getByRole("button", { name: "เปลี่ยนสนาม" }).click();
  await expect(bands).toHaveCount(1);
});

const RACE_FILE = {
  name: "races.json",
  mimeType: "application/json",
  buffer: Buffer.from(
    JSON.stringify({
      version: 1,
      races: [
        { course: "Kyoto", name: "Mile Championship", surface: "Turf", distanceM: 1600, runners: [{ number: 1, name: "Jantar Mantar", jockey: "Yutaka Take" }] },
        {
          course: "Tokyo",
          name: "Japan Cup",
          surface: "Turf",
          distanceM: 2400,
          runners: [
            { number: 1, name: "Calandagan", jockey: "Mickael Barzalona", horseCountry: "ie", jockeyCountry: "FR", fav: 2 },
            { number: 2, name: "Masquerade Ball", jockey: "Christophe Lemaire", horseCountry: "JP", jockeyCountry: "FR" },
            { number: 3, name: "Croix du Nord", jockey: "Yuichi Kitamura", horseCountry: "JP", jockeyCountry: "JP" },
          ],
        },
      ],
    }),
  ),
};

test("horses come in from a compact race file at the gate, take the page's number colours and stay upright", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the horse panel");
  const owner = await newUser(browser);
  const guest = await newUser(browser);
  const roomId = await createRoom(owner.page, "Horses");
  await owner.page.request.post(`/api/rooms/${roomId}/members`, { data: { username: guest.username } });
  await owner.page.request.patch(`/api/rooms/${roomId}`, { data: { membersCanEdit: false } });
  await guest.page.goto(`/rooms/${roomId}`);
  await boardReady(owner.page);
  await boardReady(guest.page);

  await owner.page.getByRole("button", { name: "ม้า", exact: true }).click();
  const panel = owner.page.getByRole("complementary", { name: "ม้า" });
  await panel.getByLabel("นำเข้าจาก compact JSON").setInputFiles(RACE_FILE);
  await panel.getByLabel("เรซในไฟล์").selectOption({ label: "Tokyo · Japan Cup (3 ตัว)" });
  await panel.getByRole("button", { name: "นำเข้า (แทนม้าเดิม)" }).click();

  // No course on the page yet, so the race's own goes down, with the horses at its gate.
  for (const page of [owner.page, guest.page]) {
    await expect(page.getByRole("button", { name: "Tokyo · หญ้า 2400 ม." })).toBeVisible();
    await expect(page.locator("[data-horse]")).toHaveCount(3);
    await expect(page.locator("[data-horse-label]").getByText("Masquerade Ball")).toBeAttached(); // the guest's camera may be elsewhere
  }
  await expect(panel.getByRole("list", { name: "รายชื่อม้า" }).getByRole("listitem")).toHaveText([/Calandagan/, /Masquerade Ball/, /Croix du Nord/]);

  // JRA brackets by default (3 runners: 1 white, 3 red), then the US saddle towels for everyone.
  await expect(guest.page.locator('[data-horse="1"]')).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await panel.getByLabel("สีเบอร์").selectOption("us");
  await expect(guest.page.locator('[data-horse="1"]')).toHaveCSS("background-color", "rgb(226, 52, 25)");

  // Taking number 1 swaps the two horses' numbers; own colours replace the scheme.
  await panel.getByRole("button", { name: "แก้ไขเบอร์ 2" }).click();
  const form = panel.getByRole("form", { name: "แก้ไขม้าเบอร์ 2" });
  await form.getByLabel("เบอร์", { exact: true }).fill("1");
  await form.getByLabel("ใช้สีเบอร์ของตัวเอง").check();
  await form.getByLabel("สีพื้น").fill("#7b3fbf");
  await form.getByRole("button", { name: "บันทึก" }).click();
  await expect(panel.getByRole("list", { name: "รายชื่อม้า" }).getByRole("listitem")).toHaveText([/Masquerade Ball/, /Calandagan/, /Croix du Nord/]);
  await expect(guest.page.locator('[data-horse="1"]')).toHaveCSS("background-color", "rgb(123, 63, 191)");

  // Names only by default; then jockeys with flags, then jockeys alone.
  await expect(guest.page.locator("[data-horse-label]").getByText("Mickael Barzalona")).toHaveCount(0);
  await expect(guest.page.locator("[data-horse-label] img")).toHaveCount(0);
  await panel.getByRole("checkbox", { name: "จ็อกกี้" }).check();
  await panel.getByRole("checkbox", { name: "ธงชาติ" }).check();
  await panel.getByRole("checkbox", { name: "ชื่อม้า" }).uncheck();
  await expect(guest.page.locator("[data-horse-label]").getByText("Calandagan")).toHaveCount(0);
  await expect(guest.page.locator("[data-horse-label]").getByText("Mickael Barzalona")).toBeAttached();
  await expect(guest.page.locator("[data-horse-label] img")).toHaveCount(3);
  await panel.getByLabel("ธงชาติ").uncheck();
  await expect(guest.page.locator("[data-horse-label] img")).toHaveCount(0);
  await panel.getByRole("checkbox", { name: "ชื่อม้า" }).check();

  // The label can sit on any side of the disc.
  await panel.getByRole("radio", { name: "ซ้าย" }).check();
  const disc = (await owner.page.locator('[data-horse="1"]').boundingBox())!;
  const tag = (await owner.page.locator("[data-horse-label]").getByText("Masquerade Ball").boundingBox())!;
  expect(tag.x + tag.width).toBeLessThan(disc.x);
  await panel.getByLabel(/ขนาดป้ายชื่อ/).fill("200");
  await expect(guest.page.locator("[data-horse-label]").getByText("Masquerade Ball")).toHaveCSS("font-size", "24px");
  // Horses start at twice their to-scale size; one slider resizes every horse on the page, labels with them.
  await expect(guest.page.locator('[data-horse="1"]')).toHaveCSS("width", "18px");
  await panel.getByLabel(/ขนาดม้า/).fill("100");
  await expect(guest.page.locator('[data-horse="1"]')).toHaveCSS("width", "9px");
  await expect(guest.page.locator("[data-horse-label]").getByText("Masquerade Ball")).toHaveCSS("font-size", "12px");

  // Labels off: the names leave the board but stay in the list.
  await panel.getByRole("combobox", { name: "ป้ายชื่อ" }).selectOption("off");
  await expect(guest.page.locator("[data-horse-label]").getByText("Calandagan")).toHaveCount(0);

  // Turning the board moves the horses with it but keeps them upright (the shape's transform has no rotation).
  const transform = () => owner.page.locator('.tl-shape:has([data-horse="3"])').evaluate((el) => new DOMMatrix(getComputedStyle(el).transform));
  const before = await transform();
  await owner.page.getByRole("button", { name: "หมุนกระดานตามเข็ม 15°" }).click();
  await expect(guest.page.getByRole("button", { name: "ตั้งตรง (15°)" })).toHaveCount(0); // a viewer has no turn buttons
  await expect.poll(async () => (await transform()).e).not.toBe(before.e);
  expect((await transform()).b).toBe(0);
  // So does turning a selection of horses.
  const turned = await transform();
  await owner.page.keyboard.press("ControlOrMeta+a");
  await owner.page.keyboard.press("Shift+Period");
  await expect.poll(async () => (await transform()).e).not.toBe(turned.e);
  expect((await transform()).b).toBe(0);
  await owner.page.keyboard.press("Escape");

  // A viewer sees the list but can't change it.
  await guest.page.getByRole("button", { name: "ม้า", exact: true }).click();
  const guestPanel = guest.page.getByRole("complementary", { name: "ม้า" });
  await expect(guestPanel.getByRole("listitem")).toHaveCount(3);
  await expect(guestPanel.getByRole("button", { name: /แก้ไข|ลบ|เพิ่มม้า/ })).toHaveCount(0);
});

test("the horse panel scrolls down to its add button with a full field", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the horse panel");
  const { page } = await newUser(browser);
  await createRoom(page, "Full field");
  await boardReady(page);
  await page.getByRole("button", { name: "ม้า", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "ม้า" });
  const runners = Array.from({ length: 16 }, (_, i) => ({ number: i + 1, name: `Horse ${i + 1}`, jockey: `Jockey ${i + 1}` }));
  await panel.getByLabel("นำเข้าจาก compact JSON").setInputFiles({
    name: "field.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ version: 1, races: [{ course: "Chukyo", name: "Champions Cup", surface: "Dirt", distanceM: 1800, runners }] })),
  });
  await panel.getByRole("button", { name: "นำเข้า (แทนม้าเดิม)" }).click();
  const list = panel.getByRole("list", { name: "รายชื่อม้า" }).getByRole("listitem");
  await expect(list).toHaveCount(16);

  // The panel ends inside the window, so scrolling it reaches the button under the list.
  const add = panel.getByRole("button", { name: "เพิ่มม้า" });
  await add.scrollIntoViewIfNeeded();
  const box = (await add.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  await add.click();
  await expect(list).toHaveCount(17);
});

test("horses grow up to ten times to scale, and a horse the coach points at or selects shows its name on the presentation", async ({ browser, isMobile }) => {
  test.skip(isMobile, "the desktop run covers the presentation");
  const { page } = await newUser(browser);
  const roomId = await createRoom(page, "Pointing");
  await boardReady(page);
  await page.getByRole("button", { name: "ม้า", exact: true }).click();
  const panel = page.getByRole("complementary", { name: "ม้า" });
  await panel.getByLabel("นำเข้าจาก compact JSON").setInputFiles(RACE_FILE);
  await panel.getByLabel("เรซในไฟล์").selectOption({ label: "Tokyo · Japan Cup (3 ตัว)" });
  await panel.getByRole("button", { name: "นำเข้า (แทนม้าเดิม)" }).click();
  await panel.getByLabel(/ขนาดม้า/).fill("1000");
  await expect(page.locator('[data-horse="1"]')).toHaveCSS("width", "90px");
  await panel.getByLabel(/ขนาดม้า/).fill("300");
  await panel.getByRole("combobox", { name: "ป้ายชื่อ" }).selectOption("hover");
  await page.getByRole("button", { name: "ม้า", exact: true }).click();

  const { presentToken } = (await (await page.request.get(`/api/rooms/${roomId}`)).json()) as { presentToken: string };
  const viewer = await (await browser.newContext()).newPage();
  await viewer.goto(`/p/${presentToken}`);
  const name = viewer.locator("[data-horse-label]").getByText("Calandagan");
  await expect(viewer.locator('[data-horse="1"]')).toBeAttached();
  await expect(name).toHaveCount(0);

  // Pointing at a horse shows its name there, as it does for the coach, until the pointer moves off it.
  const board = (await page.getByTestId("board").boundingBox())!;
  const disc = (await page.locator('[data-horse="1"]').boundingBox())!;
  await page.mouse.move(disc.x + disc.width / 2, disc.y + disc.height / 2, { steps: 4 });
  await expect(page.locator("[data-horse-label]").getByText("Calandagan")).toBeVisible();
  await expect(name).toBeAttached();
  await page.mouse.move(board.x + board.width - 20, board.y + board.height - 20, { steps: 4 });
  await expect(name).toHaveCount(0);

  // A selected horse keeps its name up wherever the pointer goes.
  await page.mouse.click(disc.x + disc.width / 2, disc.y + disc.height / 2);
  await page.mouse.move(board.x + board.width - 20, board.y + board.height - 20, { steps: 4 });
  await expect(name).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(name).toHaveCount(0);

  await page.getByRole("button", { name: "ม้า", exact: true }).click();
  await panel.getByRole("combobox", { name: "ป้ายชื่อ" }).selectOption("on");
  await panel.getByLabel(/ขนาดม้า/).fill("1000");
  await page.getByRole("button", { name: "ม้า", exact: true }).click();
  // At this size the discs at the gate overlap the names beside them, but every name stays on top of every disc.
  await page.keyboard.press("Shift+1");
  await page.addStyleTag({ content: "[data-horse-label] * { pointer-events: auto !important }" }); // names take no clicks; let the hit test see them
  for (const n of ["Calandagan", "Masquerade Ball", "Croix du Nord"]) {
    await expect
      .poll(async () => {
        const tag = (await page.locator("[data-horse-label]").getByText(n).boundingBox())!;
        return page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest("[data-horse-label]"), [tag.x + 4, tag.y + tag.height / 2]);
      }, n)
      .toBe(true);
  }
});
