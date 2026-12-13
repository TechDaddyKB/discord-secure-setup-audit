// Explicit owner-operated check. Never run in CI or target an established guild.
import { client, Visit, Pending } from "../desktop/discord";
import { setTimeout as delay } from "node:timers/promises";
async function exercise() {
  const { BOT_APP_ID, BOT_TOKEN, TEST_GUILD_ID, ESTABLISHED_TEST_GUILD_ID } =
    process.env;
  if (
    !BOT_APP_ID ||
    !BOT_TOKEN ||
    !TEST_GUILD_ID ||
    TEST_GUILD_ID === ESTABLISHED_TEST_GUILD_ID ||
    process.env.CI ||
    process.argv[2] !== "--practice"
  )
    throw Error();
  const api = client(BOT_TOKEN);
  if ((await api("/applications/@me")).id !== BOT_APP_ID) throw Error();
  const previous = new Visit(api, TEST_GUILD_ID);
  const placement = await previous.check();
  console.log(
    "Verified dedicated owner and Administrator. Top role:",
    placement.recommended,
  );
  const alternate = new Visit(
    api,
    TEST_GUILD_ID === "100000000000000001"
      ? "100000000000000002"
      : "100000000000000001",
  );
  let blocked = false;
  try {
    await alternate.check();
  } catch (e) {
    blocked = e instanceof Error && e.message.includes("other servers");
  }
  if (!blocked) throw Error();
  console.log(
    "Interrupted visit blocked a different target before guild inspection.",
  );
  const visit = new Visit(api, TEST_GUILD_ID);
  try {
    const { label } = await visit.begin();
    console.log(
      "Match this visit number in the owner DM and react with ✅:",
      label,
    );
    const deadline = Date.now() + 175000;
    while (Date.now() < deadline) {
      await delay(4500);
      try {
        const server = await visit.scan(false);
        if (
          server.id !== TEST_GUILD_ID ||
          !server.roles.length ||
          server.members
        )
          throw Error();
        console.log(
          "Owner reaction verified. Standard scan validated in memory.",
        );
        await visit.check();
        console.log("Connected placement recheck passed.");
        return;
      } catch (e) {
        if (!(e instanceof Pending)) throw e;
      }
    }
    throw Error();
  } finally {
    if (visit.canLeave) {
      await visit.leave();
      console.log("Practice bot removal verified.");
    }
  }
}
exercise().catch((e) => {
  const message = e instanceof Error ? e.message : "";
  console.error(
    "Practice check failed.",
    /^Discord returned \d+/.exec(message)?.[0] ??
      "Check membership, placement, app ownership and owner confirmation.",
  );
  process.exitCode = 1;
});
