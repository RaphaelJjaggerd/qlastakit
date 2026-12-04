// The router wires the not_a_member recovery into its query and mutation caches (PRD 3.2).
// The handler's own logic is tested in not-a-member.test.ts; this proves it is attached.
import { useMutation, useQuery } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { getRouter } from "./router";
import { sessionFor } from "./test-session";

vi.mock("@qlastakit/api-client", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  configureApi: () => {},
}));

const notAMember = { error: { code: "not_a_member", message: "You are not a member" } };

function setup() {
  const source = { ...sessionFor(null), activatePersonalOrganization: vi.fn(async () => true) };
  const reload = vi.fn();
  const Wrap = getRouter(source, reload).options.Wrap!;
  return { source, reload, Wrap };
}

test("a query failing with not_a_member activates the personal org and reloads", async () => {
  const { source, reload, Wrap } = setup();
  function Probe() {
    useQuery({
      queryKey: ["probe"],
      queryFn: () => Promise.reject(notAMember),
      retry: false,
    });
    return null;
  }
  render(
    <Wrap>
      <Probe />
    </Wrap>,
  );
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(source.activatePersonalOrganization).toHaveBeenCalledTimes(1);
});

test("a mutation failing with not_a_member activates the personal org and reloads", async () => {
  const { source, reload, Wrap } = setup();
  function Probe() {
    const { mutate } = useMutation({ mutationFn: () => Promise.reject(notAMember) });
    return <button onClick={() => mutate()}>go</button>;
  }
  const { getByText } = render(
    <Wrap>
      <Probe />
    </Wrap>,
  );
  getByText("go").click();
  await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  expect(source.activatePersonalOrganization).toHaveBeenCalledTimes(1);
});
