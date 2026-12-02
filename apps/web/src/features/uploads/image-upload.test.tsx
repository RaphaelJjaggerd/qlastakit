// The image control signs, PUTs to the signed URL, saves, and reports the new URL; a wrong
// type or an oversize file is refused in the browser before anything is signed.
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, test, vi } from "vitest";
import "@/i18n";
import { ImageUpload } from "./image-upload";

const sign = vi.fn(async (_i: { contentType: string; size: number }) => ({
  uploadUrl: "http://s3.test/put",
}));
const save = vi.fn(async () => ({ url: "http://files.test/a.png?v=1" }));
const onSaved = vi.fn();
const fetchMock = vi.fn(
  async (_url: string, _init?: RequestInit) => new Response(null, { status: 200 }),
);

afterEach(() => vi.clearAllMocks());

function setup() {
  vi.stubGlobal("fetch", fetchMock);
  render(
    <ImageUpload
      label="Photo"
      current={null}
      fallback="AD"
      sign={sign}
      save={save}
      onSaved={onSaved}
    />,
  );
  return screen.getByLabelText("Photo") as HTMLInputElement;
}

test("a valid image is signed, PUT with its content type, saved and reported", async () => {
  const input = setup();
  const file = new File([new Uint8Array(500)], "a.png", { type: "image/png" });
  await userEvent.upload(input, file);
  await screen.findByRole("status");
  expect(sign).toHaveBeenCalledWith({ contentType: "image/png", size: 500 });
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(url).toBe("http://s3.test/put");
  expect(init).toMatchObject({ method: "PUT", headers: { "content-type": "image/png" } });
  expect(save).toHaveBeenCalled();
  expect(onSaved).toHaveBeenCalledWith("http://files.test/a.png?v=1");
});

test("a wrong type is refused before anything is signed", async () => {
  const input = setup();
  await userEvent.upload(input, new File(["x"], "a.gif", { type: "image/gif" }), {
    applyAccept: false,
  });
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("PNG, JPEG or WebP"));
  expect(sign).not.toHaveBeenCalled();
});

test("an oversize file is refused before anything is signed", async () => {
  const input = setup();
  await userEvent.upload(
    input,
    new File([new Uint8Array(2 * 1024 * 1024 + 1)], "a.png", { type: "image/png" }),
  );
  await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("2 MB"));
  expect(sign).not.toHaveBeenCalled();
});

test("a failed PUT shows the error and does not save", async () => {
  fetchMock.mockResolvedValueOnce(new Response(null, { status: 403 }));
  const input = setup();
  await userEvent.upload(input, new File(["x"], "a.png", { type: "image/png" }));
  await waitFor(() => expect(screen.getByRole("alert")).toBeTruthy());
  expect(save).not.toHaveBeenCalled();
  expect(onSaved).not.toHaveBeenCalled();
});
