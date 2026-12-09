import { useState } from "react";
import { Link } from "react-router-dom";
import { Building2, Check, Plus } from "lucide-react";
import type { Organization } from "../lib/types";
import { initials } from "../lib/utils";
import { useAuth } from "../contexts/AuthContext";
import { useOrganizations } from "../contexts/OrganizationContext";
import { useToast } from "../contexts/ToastContext";

/** The organization's logo, or its initials on a tinted square when it has none. */
export function OrganizationLogo({
  organization,
  size = "large",
}: {
  organization: Pick<Organization, "name" | "logo_url">;
  size?: "small" | "large";
}) {
  const [failed, setFailed] = useState(false);
  const words = organization.name
    .replace(/^(USC|University of San Carlos)\s+/i, "")
    .split(/\s+/)
    .filter((word) => /^[A-Z0-9]/.test(word));
  const label = initials(words.join(" ")).toUpperCase();
  return (
    <span className={"organization-logo organization-logo-" + size}>
      {organization.logo_url && !failed ? (
        <img
          src={organization.logo_url}
          alt=""
          onError={() => setFailed(true)}
        />
      ) : label ? (
        <span aria-hidden="true">{label}</span>
      ) : (
        <Building2 size={size === "small" ? 12 : 24} aria-hidden="true" />
      )}
    </span>
  );
}

export function FollowButton({
  organization,
  compact = false,
}: {
  organization: Organization;
  compact?: boolean;
}) {
  const { profile } = useAuth();
  const { following, follow, upgraded } = useOrganizations();
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  if (!upgraded || organization.archived_at || profile?.role === "admin")
    return null;
  if (!profile)
    return compact ? null : (
      <Link
        className="button"
        to="/login"
        state={{ from: "/organizations/" + organization.id }}
      >
        <Plus size={16} aria-hidden="true" /> Sign in to follow
      </Link>
    );
  const on = following(organization.id);
  return (
    <button
      type="button"
      className={"button follow-button " + (on ? "is-following" : "")}
      aria-pressed={on}
      aria-label={(on ? "Following " : "Follow ") + organization.name}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await follow(organization.id, !on);
          notify(
            on
              ? "You unfollowed " + organization.name + "."
              : "Following " +
                  organization.name +
                  ". You'll hear about their new events.",
          );
        } catch (e) {
          notify((e as Error).message, true);
        } finally {
          setBusy(false);
        }
      }}
    >
      {on ? (
        <Check size={16} aria-hidden="true" />
      ) : (
        <Plus size={16} aria-hidden="true" />
      )}
      {on ? "Following" : "Follow"}
    </button>
  );
}
