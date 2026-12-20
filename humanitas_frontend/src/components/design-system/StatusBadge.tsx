import React from "react";

export type StatusVariant =
  | "draft"
  | "pending"
  | "approved"
  | "rejected"
  | "active"
  | "inactive"
  | "paid"
  | "unpaid"
  | "partial"
  | "cancelled"
  | "overdue"
  | "in_progress"
  | "completed"
  | "open"
  | "closed"
  | "low_stock"
  | "out_of_stock";

interface StatusBadgeProps {
  status: StatusVariant | string;
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  dot?: boolean;
}

const variantStyles: Record<string, { bg: string; text: string; dot: string }> = {
  active: { bg: "bg-emerald-500/10 dark:bg-emerald-500/20", text: "text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },
  approved: { bg: "bg-emerald-500/10 dark:bg-emerald-500/20", text: "text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },
  completed: { bg: "bg-emerald-500/10 dark:bg-emerald-500/20", text: "text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },
  paid: { bg: "bg-emerald-500/10 dark:bg-emerald-500/20", text: "text-emerald-700 dark:text-emerald-400", dot: "bg-emerald-500" },

  pending: { bg: "bg-warning/10 dark:bg-warning/20", text: "text-warning-foreground dark:text-warning-foreground", dot: "bg-warning" },
  in_progress: { bg: "bg-primary/10 dark:bg-primary/20", text: "text-primary dark:text-primary/80", dot: "bg-primary/100" },
  partial: { bg: "bg-warning/10 dark:bg-warning/20", text: "text-warning-foreground dark:text-warning-foreground", dot: "bg-warning" },
  open: { bg: "bg-primary/10 dark:bg-primary/20", text: "text-primary dark:text-primary/80", dot: "bg-primary/100" },

  draft: { bg: "bg-muted-foreground/10 dark:bg-muted-foreground/20", text: "text-foreground dark:text-muted-foreground", dot: "bg-muted-foreground" },
  inactive: { bg: "bg-muted-foreground/10 dark:bg-muted-foreground/20", text: "text-muted-foreground dark:text-muted-foreground", dot: "bg-muted-foreground" },
  closed: { bg: "bg-muted-foreground/10 dark:bg-muted-foreground/20", text: "text-muted-foreground dark:text-muted-foreground", dot: "bg-muted-foreground" },

  rejected: { bg: "bg-rose-500/10 dark:bg-rose-500/20", text: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500" },
  cancelled: { bg: "bg-rose-500/10 dark:bg-rose-500/20", text: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500" },
  overdue: { bg: "bg-rose-500/10 dark:bg-rose-500/20", text: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500" },
  unpaid: { bg: "bg-rose-500/10 dark:bg-rose-500/20", text: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500" },
  out_of_stock: { bg: "bg-rose-500/10 dark:bg-rose-500/20", text: "text-rose-700 dark:text-rose-400", dot: "bg-rose-500" },
  low_stock: { bg: "bg-warning/10 dark:bg-warning/20", text: "text-warning-foreground dark:text-warning-foreground", dot: "bg-warning" },
};

const defaultStyle = {
  bg: "bg-muted-foreground/10 dark:bg-muted-foreground/20",
  text: "text-foreground dark:text-muted-foreground",
  dot: "bg-muted-foreground",
};

const sizeStyles = {
  sm: "px-2 py-0.5 text-xs",
  md: "px-2.5 py-1 text-xs",
  lg: "px-3 py-1.5 text-sm",
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = "md",
  className = "",
  dot = true,
}) => {
  const normalizedKey = status.toLowerCase().replace(/[\s-]/g, "_");
  const style = variantStyles[normalizedKey] || defaultStyle;
  const displayLabel = label || status.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium rounded-full border border-transparent select-none ${style.bg} ${style.text} ${sizeStyles[size]} ${className}`}
    >
      {dot && <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />}
      <span>{displayLabel}</span>
    </span>
  );
};
