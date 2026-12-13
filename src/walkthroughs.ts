import { access, external, onboardingStatus, type Server } from "./model";
import { list } from "./catalog";
import { filters, levels, roomName } from "./protection";
import { resolve, gaps } from "./permissions";
export function controls(s: Server) {
  const n = s.native;
  const state = (value?: boolean) =>
    value === undefined ? undefined : value ? "On" : "Off";
  const power = (bits: bigint) => {
    const roles = s.roles
      .filter((r) => BigInt(r.permissions) & (bits | 8n))
      .map((r) => r.name);
    const rooms = s.rooms
      .filter((c) =>
        c.permission_overwrites.some((x) => BigInt(x.allow) & bits),
      )
      .map((c) => c.name);
    return (
      "Server roles including administrators · " +
      (roles.join(", ") || "none") +
      ". Room or category allows · " +
      (rooms.join(", ") || "none")
    );
  };
  const apps = s.rooms.filter(
    (c) =>
      c.type !== 4 &&
      (s.roles.some(
        (r) => access(s, c, [r.id]) & external && !(BigInt(r.permissions) & 8n),
      ) ||
        s.members?.some(
          (m) =>
            !m.owner &&
            !m.bot &&
            resolve(s, c, m.roles, m, undefined, false).value & external,
        )),
  );
  const bots = s.roles.filter((r) => r.managed);
  const integrations = bots.map(
    (r) => r.name + " · " + (list(BigInt(r.permissions)) || "no server powers"),
  );
  const risks = s.members
    ?.filter((m) => m.bot)
    .map(
      (m, i) =>
        "Bot " +
        (i + 1) +
        " · " +
        (list(
          s.roles
            .filter((r) => m.roles.includes(r.id) || r.id === s.id)
            .reduce((v, r) => v | BigInt(r.permissions), 0n),
        ) || "no powers"),
    );
  const cards: [string, string, string | undefined, string, string, string][] =
    [
      [
        "verification",
        "Verification level",
        n?.verification === undefined ? undefined : levels[n.verification],
        "Slow down throwaway accounts. Start at Medium. Higher checks may delay newcomers or require a phone.",
        "Safety Setup → Verification Level",
        "Choose Medium or stronger. Check a newcomer without a role can still get help.",
      ],
      [
        "media",
        "Media filter",
        n?.media === undefined ? undefined : filters[n.media],
        "Unwanted images can reach people before staff see them. Scan everyone. Safe uploads can also be blocked.",
        "Safety Setup → Explicit Media Content Filter",
        "Choose all members. Ask how to appeal a mistaken block. Never test with unsafe media.",
      ],
      [
        "moderation",
        "AutoMod",
        n?.rules
          ? n.rules.filter((r) => r.enabled).length +
            " enabled out of " +
            n.rules.length
          : undefined,
        "Limit spam, mentions and risky phrases. Review exemptions and legitimate event announcements first.",
        "AutoMod → select a rule",
        "Check the trigger, actions and exceptions against the preview below. Send alerts only to a private staff room.",
      ],
      [
        "mfa",
        "Moderator two-factor authentication",
        state(n?.mfa),
        "A stolen staff password can endanger every room. Help moderators enroll first or they may lose moderation access.",
        "Safety Setup → Require 2FA for moderator actions",
        "Enable with the owner account after staff save recovery codes. Test a routine action as a moderator.",
      ],
      [
        "external",
        "External apps",
        n
          ? power(external) +
            ". Possible public replies in " +
            (apps.map((c) => c.name).join(", ") || "no detected rooms") +
            (s.members && !s.rooms.some((c) => gaps(s, c).length)
              ? ""
              : ". Incomplete coverage. Check personal access.")
          : undefined,
        "Personal apps can post publicly. Turn off Use External Apps for ordinary roles. Private replies can still work.",
        "Roles → Permissions → Use External Apps",
        "Review every grant in Visual editor. Check category overrides and individual exceptions. Test a harmless command as a member.",
      ],
      [
        "invites",
        "Invites",
        n?.invites
          ? (n.features?.includes("INVITES_DISABLED") ? "Paused · " : "") +
            n.invites.total +
            " active · " +
            n.invites.lasting +
            " unlimited with no expiry. " +
            power(1n)
          : undefined,
        "Old links can admit surprise guests. Review never-expiring links. Removing one can break a welcome page.",
        "Invites → check uses and expiration",
        "Replace stale links with short-lived ones. Limit Create Invite in Roles. Test the intended welcome link.",
      ],
      [
        "hooks",
        "Webhooks",
        n?.hooks
          ? n.hooks.length +
            " hooks · " +
            n.hooks.map((id) => "#" + roomName(s, id)).join(", ") +
            ". " +
            power(1n << 29n)
          : undefined,
        "A leaked webhook can post as a trusted service. Replacing it may stop notifications.",
        "Integrations → Webhooks",
        "Match each destination to its owner. Replace untrusted hooks and update the sender privately. Never share a webhook URL.",
      ],
      [
        "bots",
        "Bots and integrations",
        n
          ? ([...integrations, ...(risks ?? [])].join(". ") ||
              "No managed roles detected") +
            (risks ? "" : ". Deep scan needed for combined powers.")
          : undefined,
        "Administrator bypasses private rooms. Two bots enforcing the same rule may act twice. Removing powers may stop verification or reports.",
        "Integrations → Bots and Apps → Roles",
        "Check commands, role order, private access and moderation overlap. Keep one service per job. Test before removing a service.",
      ],
      [
        "raid",
        "Raid protection",
        n?.raidDisabled
          ? "Raid alerts disabled"
          : n?.raidAlerts
            ? "Safety alerts destination #" +
              roomName(s, n.raidAlerts) +
              " · check raid detection manually"
            : undefined,
        "Sudden joins can overwhelm staff. Check raid alerts and who reads them. Pausing invites also pauses legitimate arrivals.",
        "Safety Setup → Raid Protection and CAPTCHA",
        "Where available, enable alerts in a private staff room. Review mention raid detection below. Check pause controls and agree on a reopening time.",
      ],
      [
        "screening",
        "Rules Screening",
        state(n?.screening),
        "Members may speak before accepting rules. Screening can delay newcomers and grants no role.",
        "Safety Setup → Rules Screening",
        "On a Community server, add short rules and enable agreement. Test as a new member before assigning any role.",
      ],
      [
        "onboarding",
        "Community Onboarding",
        n?.onboardingKnown
          ? state(s.onboarding) + " · " + onboardingStatus(s).message
          : undefined,
        "Defaults can expose old messages. Use the entrance for public chat. A self-selected role must never unlock staff rooms.",
        "Onboarding → Default Channels → Questions",
        "Review who can read each room and every answer. Check seven defaults and five open chats in standard mode. Preview as a newcomer before enabling.",
      ],
    ];
  return cards;
}
