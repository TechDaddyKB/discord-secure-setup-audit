import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { Request } from "./discord";
import { draft, config, put, snow, titles, type Receipt } from "../src/posts";
import type { Project, Server } from "../src/model";
import { path } from "../src/handoff";
import { hash, signature, equalRoom, equalRole } from "./plan";
import { log } from "../src/transfer";

export const command = z.object({
  slot: z.uuid(),
  index: z.number().int().min(0).max(3),
  action: z.enum(["preview", "approve", "send", "recover"]),
  digest: z.string().optional(),
  message: snow.optional(),
});
export type Command = z.infer<typeof command>;
type Context = {
  api: Request;
  bot: string;
  server: Server;
  active: () => boolean;
  ask: (reason: string, digest: string) => Promise<string>;
  confirm: (digest: string) => Promise<void>;
};
const manual =
  "Open the designated post in Discord and check its author and text. No automatic replacement will be sent.";
async function read(api: Request, bot: string, room: string, id: string) {
  try {
    const m = await api(
      "/channels/" + snow.parse(room) + "/messages/" + snow.parse(id),
    );
    if (
      m.id === id &&
      m.channel_id === room &&
      m.author?.id === bot &&
      m.author.bot === true &&
      !m.webhook_id &&
      m.type === 0 &&
      typeof m.content === "string" &&
      m.content.length &&
      m.content.length <= 2000 &&
      !m.attachments?.length &&
      !m.components?.length &&
      !m.embeds?.length
    )
      return {
        text: m.content as string,
        edited: m.edited_timestamp ?? null,
        flags: m.flags ?? 0,
        quiet:
          !m.mention_everyone &&
          !m.mention_roles?.length &&
          !m.mentions?.length,
      };
  } catch {}
  throw Error("Cannot verify this plain text post. " + manual);
}
export class Publishing {
  private ticket?: { digest: string; label?: string };
  async run(
    a: Command,
    p: Project,
    save: (p: Project) => void,
    c: Context,
    approve: (detail: string) => Promise<boolean>,
  ) {
    const { api, bot, server: s } = c,
      i = a.index;
    const check = () => {
      if (!c.active()) throw Error("This visit ended.");
    };
    check();
    if (
      p.review ||
      p.mode !== "Review" ||
      s.id !== p.base.id ||
      s.id !== p.draft.id ||
      !snow.safeParse(bot).success
    )
      throw Error("Open the original owner project with its dedicated bot.");
    const posts = config(p),
      old = posts.receipts[i];
    if (posts.owners[i])
      throw Error(
        "Only the owner can edit their own post. Copy the revised text.",
      );
    if (old && old.bot !== bot)
      throw Error("Reconnect the original bot. " + manual);
    if (a.action === "recover") {
      if (!old?.pending) throw Error("No uncertain delivery.");
      const id = old.id ?? a.message;
      if (
        !id ||
        posts.receipts.some((r, j) => i !== j && r?.id === id) ||
        !s.rooms.some((r) => r.type === 0 && r.id === old.room)
      )
        throw Error(manual);
      const found = await read(api, bot, old.room, id);
      if (found.text !== old.text && found.text !== old.attempt)
        throw Error(manual);
      check();
      put(posts.receipts, i, {
        ...old,
        id,
        pending: false,
        text: found.text,
        attempt: undefined,
      });
      log(p, "Checked delivery of " + titles[i]);
      save(p);
      return {
        receipt: posts.receipts[i],
        message:
          "Found the designated post. Review its wording. Nothing was sent.",
      };
    }
    if (old?.id && posts.receipts.some((r, j) => j !== i && r?.id === old.id))
      throw Error("Two templates point to the same post. " + manual);
    if (old?.pending) throw Error("Delivery is uncertain. " + manual);
    const d = draft(p, i),
      room = d.room;
    if (
      !room ||
      d.issues.length ||
      !snow.safeParse(room.id).success ||
      (old && old.room !== room.id)
    )
      throw Error("Check the original destination and all message details.");
    if (
      p.draft.name !== s.name ||
      draft(p, i, s).stamp !== d.stamp ||
      d.rooms.some(
        (id) =>
          !equalRoom(
            p.draft.rooms.find((x) => x.id === id),
            s.rooms.find((x) => x.id === id),
          ),
      ) ||
      d.roles.some(
        (id) =>
          !equalRole(
            p.draft.roles.find((x) => x.id === id),
            s.roles.find((x) => x.id === id),
          ),
      )
    )
      throw Error(
        "Names or permissions differ. Resolve them in Compare first.",
      );
    if (
      !old &&
      [...posts.owners, ...posts.receipts].some(
        (r) =>
          r?.room === room.id &&
          (("pending" in r && r.pending === true) || r.text === d.body),
      )
    )
      throw Error(
        "Check the other tracked post in this room before creating another.",
      );
    const current = old?.id ? await read(api, bot, room.id, old.id) : undefined;
    const destination = path(s, room),
      before = current?.text,
      changed = !!old && before !== old.text;
    const digest = hash([
        "post",
        a.slot,
        i,
        p,
        signature(s),
        bot,
        current,
        d.body,
      ]),
      code = digest.slice(0, 16);
    const verb = old ? "Edit post " + old.id : "Create one new post";
    const detail =
      verb +
      " in " +
      destination +
      "\nServer " +
      s.id +
      " · Plan " +
      code +
      "\n" +
      (changed
        ? "Discord text changed outside the project. Preserve any custom wording first.\n"
        : "") +
      "Final text\n" +
      d.body;
    check();
    if (a.action === "preview") {
      this.ticket = { digest };
      return {
        preview: { digest, destination, before, changed, after: d.body, verb },
      };
    }
    const t = this.ticket;
    if (!t || t.digest !== digest || digest !== a.digest) {
      this.ticket = undefined;
      throw Error("The plan or Discord changed. Preview again. " + manual);
    }
    if (current && before === d.body) {
      if (
        a.action !== "approve" ||
        !(await approve(
          "Record this existing text without editing Discord?\n" + detail,
        ))
      )
        return { message: "Canceled." };
      check();
      this.ticket = undefined;
      const receipt = { ...old!, text: d.body, stamp: d.stamp };
      put(posts.receipts, i, receipt);
      save(p);
      return { receipt, message: "Verified existing text. Nothing sent." };
    }
    if (a.action === "approve" && !t.label) {
      if (!(await approve(detail))) return { message: "Canceled." };
      check();
      t.label = await c.ask(
        "Approve a real channel message. " +
          verb +
          " in " +
          destination +
          ". Check the entire text in the app and match plan " +
          code +
          ". Mentions disabled.",
        digest,
      );
      return { label: t.label };
    }
    if (!t.label || a.action !== "send")
      throw Error("Approve the exact preview first.");
    await c.confirm(digest);
    this.ticket = undefined;
    check();
    // The owner may have taken time to respond. Check the precise target again
    // after consuming the approval, before committing the recovery record.
    if (
      old?.id &&
      hash(await read(api, bot, room.id, old.id)) !== hash(current)
    )
      throw Error("The post changed during approval. " + manual);
    check();
    const pending: Receipt = {
      room: room.id,
      bot,
      id: old?.id,
      pending: true,
      text: before ?? d.body,
      prior: before,
      attempt: d.body,
      stamp: old?.stamp ?? d.stamp,
    };
    put(posts.receipts, i, pending);
    log(p, "Pending " + titles[i] + " delivery");
    save(p);
    try {
      const body = {
        content: d.body,
        allowed_mentions: { parse: [] },
        ...(!old
          ? {
              flags: (1 << 12) | (1 << 2), // SUPPRESS_NOTIFICATIONS and SUPPRESS_EMBEDS
              nonce: randomBytes(12).toString("hex"),
              enforce_nonce: true,
            }
          : {}),
      };
      const sent = await api(
        "/channels/" + room.id + "/messages" + (old ? "/" + old.id : ""),
        old ? "PATCH" : "POST",
        body,
        "Reviewed channel post " + code,
      );
      const id = snow.parse(sent.id);
      if (
        (old && old.id !== id) ||
        sent.channel_id !== room.id ||
        sent.author?.id !== bot
      )
        throw Error();
      pending.id = id;
      save(p);
      const observed = await read(api, bot, room.id, id);
      if (
        observed.text !== d.body ||
        !observed.quiet ||
        (!old && !(observed.flags & 4096))
      )
        throw Error();
      const receipt: Receipt = {
        room: room.id,
        bot,
        id,
        text: d.body,
        stamp: d.stamp,
        pending: false,
        prior: before,
      };
      put(posts.receipts, i, receipt);
      log(p, "Verified " + titles[i] + " delivery");
      save(p);
      return {
        receipt,
        message: "Verified in Discord. Only this post was written.",
      };
    } catch {
      return {
        receipt: pending,
        message: "Delivery uncertain. Do not resend. " + manual,
      };
    }
  }
}
