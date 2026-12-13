import { choices, path, roleLabel, rows, source } from "./handoff";
import type { Project } from "./model";
import {
  identity,
  jobs,
  keys,
  reviewed,
  stale,
  ticketChecks,
} from "./services";
const escape = (x: string) =>
  x
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replace(/[\u202a-\u202e\u2066-\u2069]/g, "");
const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{font:17px/1.55 system-ui;color:#102342;margin:auto;padding:5%;max-width:52rem;overflow-wrap:anywhere}header{border-top:6px solid #007e70;padding-top:12px}h2{border-bottom:2px solid #007e70}aside{padding:1em;border-left:5px solid #007e70;background:#eef9f8}strong{color:#92204a}article{break-before:page}li{margin:.6em 0}a{color:#045b90}</style><header>Tech Daddy Digital · Discord Secure Setup &amp; Audit</header><h1>${title}</h1>${body}</html>`;
export function book(p: Project, shared: boolean) {
  if (p.review) throw Error("Open your own project.");
  // Shared output uses a fixed vocabulary. Never redact an already personalized document.
  const h = choices(p);
  if (shared)
    return page(
      "Newcomer test checklist",
      "<p>Use a regular account after the helper leaves. Ask staff for help privately. Never share login codes.</p>" +
        keys
          .filter((k) => h.tasks[k] && h.tasks[k]?.method !== "Skip")
          .map((k) => "<h2>□ " + jobs[k][0] + "</h2><p>" + jobs[k][2] + "</p>")
          .join("") +
        "<p>□ Report unexpected access to the owner privately. Leave out names, screenshots and message content.</p>",
    );
  const s = source(p),
    all = rows(p);
  const receipt = all
    .map(
      (r) =>
        "<li>" +
        r.title +
        " · " +
        escape(r.service) +
        " · " +
        r.t.responsible +
        (r.room ? " · " + escape(path(s, r.room)) : "") +
        (r.role ? " · " + escape(roleLabel(r.role)) : "") +
        " · " +
        (!r.active
          ? "Skipped"
          : r.tested
            ? "Member test reported"
            : r.configured
              ? "Owner configured"
              : r.prepared
                ? "Prepared"
                : "Needs attention") +
        "</li>",
    )
    .join("");
  const detail = all
    .filter((r) => r.active)
    .map((r) => {
      const provider = r.provider,
        room = r.room,
        link =
          room && /^\d{16,21}$/.test(s.id) && /^\d{16,21}$/.test(room.id)
            ? "https://discord.com/channels/" + s.id + "/" + room.id
            : "";
      return (
        "<article><h2>" +
        r.title +
        "</h2><aside>" +
        escape(r.service) +
        " → " +
        (room
          ? (link ? '<a href="' + link + '">' : "") +
            escape(path(s, room)) +
            (link ? "</a>" : "")
          : "Check settings") +
        (r.role ? " → " + escape(roleLabel(r.role)) : "") +
        "</aside>" +
        r.blockers
          .map((x) => "<p><strong>Wait · " + escape(x) + "</strong></p>")
          .join("") +
        "<p>" +
        escape(r.instructions) +
        "</p>" +
        (provider
          ? "<p>Provider research · " +
            escape(
              provider.name +
                " · " +
                identity(provider) +
                " · " +
                provider.cost +
                " " +
                provider.review,
            ) +
            "</p>" +
            (!stale()
              ? '<a href="' +
                provider.site +
                '">Provider reference</a> ' +
                (provider.policy
                  ? '<a href="' + provider.policy + '">Privacy</a>'
                  : "")
              : "Review expired.")
          : "") +
        (r.j === "tickets" && r.method === "Installed"
          ? "<ol>" +
            Object.values(ticketChecks)
              .map((step) => "<li>" + escape(step) + "</li>")
              .join("") +
            "</ol>"
          : "") +
        (r.steps ? "<p>" + escape(r.steps) + "</p>" : "") +
        "<ul>" +
        r.notes.map((x) => "<li>" + escape(x) + "</li>").join("") +
        "</ul><p>Discord checks · " +
        (r.checked ? "Matched recorded settings" : "Not confirmed") +
        " · Owner setup · " +
        (r.configured ? "Reported" : "Pending") +
        " · Member test · " +
        (r.tested ? "Reported" : "Pending") +
        "</p><p>□ " +
        r.test +
        "</p><p>To undo · " +
        r.undo +
        " Recheck room access before removing a service.</p></article>"
      );
    })
    .join("");
  return page(
    "Private setup book",
    "<p>" +
      escape(s.name) +
      " · " +
      s.id +
      " · plan v" +
      p.version +
      " · " +
      new Date().toISOString().slice(0, 10) +
      "</p><p>Last saved layout or example. Recheck in Discord. Private local file. Do not share.</p><ol>" +
      receipt +
      "</ol><aside>First secure private logs. Keep manual entry open. Use one Member grant. Place resident role managers above the role they grant and below staff. Keep changes at the category. Never give a resident bot Administrator for convenience.</aside><p>Only the owner installs and configures services. Check official identity and data deletion terms. The app cannot see dashboard switches. Test after removing the temporary bot. Research reviewed " +
      reviewed +
      ". No vendor certification.</p>" +
      detail,
  );
}
