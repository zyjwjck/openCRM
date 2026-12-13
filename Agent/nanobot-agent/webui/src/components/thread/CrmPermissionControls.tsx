import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Check, Pencil, Shield, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";
import type { CrmOperationPermissions } from "@/lib/types";

const DEFAULT_PERMISSIONS: CrmOperationPermissions = {
  read: true,
  write: true,
  delete: false,
};

export function CrmPermissionControls({
  permissions,
  disabled,
  onChange,
}: {
  permissions: CrmOperationPermissions;
  disabled?: boolean;
  onChange?: (permissions: CrmOperationPermissions) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const perms = permissions ?? DEFAULT_PERMISSIONS;

  const update = useCallback(
    (key: "write" | "delete") => {
      onChange?.({ ...perms, [key]: !perms[key] });
    },
    [onChange, perms],
  );

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild disabled={disabled || !onChange}>
        <button
          type="button"
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-control border border-transparent px-2.5 text-[12px] font-semibold",
            perms.delete
              ? "text-orange-600 hover:bg-orange-500/8 dark:text-orange-300"
              : "text-muted-foreground hover:bg-foreground/[0.045] hover:text-foreground dark:hover:bg-white/[0.06]",
          )}
          title={t("crmPermission.title", "CRM Operation Permissions")}
        >
          <Shield className={cn("h-3.5 w-3.5", perms.delete && "text-orange-500")} />
          <span className="max-w-[8rem] truncate">
            {t("crmPermission.title", "CRM Permission")}
          </span>
          {perms.delete && <ShieldAlert className="h-3.5 w-3.5 text-orange-500" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-56">
        <DropdownMenuItem
          disabled
          onSelect={(event) => event.preventDefault()}
          className="flex h-10 items-center gap-3 px-3 text-[13.5px] font-semibold"
        >
          <span className="grid h-4 w-4 shrink-0 place-items-center">
            {perms.read && <Check className="h-4 w-4" />}
          </span>
          <Shield className="h-4 w-4" />
          <span className="min-w-0 flex-1 truncate">
            {t("crmPermission.read", "Read (always on)")}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => update("write")}
          className="flex h-10 items-center gap-3 px-3 text-[13.5px] font-semibold"
        >
          <span className="grid h-4 w-4 shrink-0 place-items-center">
            {perms.write && <Check className="h-4 w-4" />}
          </span>
          <Pencil className="h-4 w-4" />
          <span className="min-w-0 flex-1 truncate">
            {t("crmPermission.write", "Write")}
          </span>
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => update("delete")}
          className="flex h-10 items-center gap-3 px-3 text-[13.5px] font-semibold text-orange-600 focus:text-orange-600 dark:text-orange-300 dark:focus:text-orange-300"
        >
          <span className="grid h-4 w-4 shrink-0 place-items-center">
            {perms.delete && <Check className="h-4 w-4" />}
          </span>
          <ShieldAlert className="h-4 w-4" />
          <span className="min-w-0 flex-1 truncate">
            {t("crmPermission.delete", "Delete")}
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}