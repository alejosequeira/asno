"use client";

import { dueLabel } from "@/lib/dates";
import type { Priority } from "@/lib/types";
import { PRIORITY_LABEL } from "@/lib/types";

export const PRIORITY_COLOR: Record<Priority, string> = {
  1: "var(--high)",
  2: "var(--mid)",
  3: "var(--low)",
};

export function PriorityDot({ p }: { p: Priority }) {
  return (
    <span
      title={`Prioridad ${PRIORITY_LABEL[p].toLowerCase()}`}
      className="inline-block w-2 h-2 rounded-full flex-none"
      style={{ background: PRIORITY_COLOR[p] }}
    />
  );
}

export function DueBadge({ date }: { date: string }) {
  const { text, tone } = dueLabel(date);
  const color = tone === "overdue" ? "var(--high)" : tone === "soon" ? "var(--accent)" : "var(--muted)";
  return (
    <span className="text-xs whitespace-nowrap" style={{ color }}>
      {text}
    </span>
  );
}

const URL_RE = /(https?:\/\/[^\s)]+)/g;

export function extractLinks(text: string): string[] {
  return Array.from(new Set(text.match(URL_RE) ?? []));
}

/** Texto con los links clickeables. */
export function Linkified({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <a
            key={i}
            href={part}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="underline break-all accent"
          >
            {part}
          </a>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}

export function PrioritySelect({
  value,
  onChange,
}: {
  value: Priority;
  onChange: (p: Priority) => void;
}) {
  return (
    <div className="inline-flex border line rounded-lg overflow-hidden text-sm">
      {([1, 2, 3] as Priority[]).map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => onChange(p)}
          className="px-3 py-1.5 flex items-center gap-1.5"
          style={value === p ? { background: "var(--accent-soft)", fontWeight: 600 } : undefined}
        >
          <PriorityDot p={p} /> {PRIORITY_LABEL[p]}
        </button>
      ))}
    </div>
  );
}
